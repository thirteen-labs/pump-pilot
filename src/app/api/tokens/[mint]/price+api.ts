import { TokenPriceSchema, type TokenPrice } from '@/features/market/price';
import { readServerConfig } from '@/server/config';
import { getDatabase } from '@/server/database/client';
import { PUMP_PROGRAM_ADDRESS } from '@/server/market/pump-program';
import { SolanaRpcClient, SolanaRpcError } from '@/server/market/solana-rpc';
import { decodeBondingCurveReserves, spotSolPerToken } from '@/server/market/pricing';
import { getMarketToken } from '@/server/market/repository';
import { createRateLimiter } from '@/server/status/rate-limit';

const mintPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Each price check costs two Solana RPC calls, so this public route gets
 * the same per-caller budget as the status endpoint (burst 10, refill
 * 30/min, in-memory per process).
 */
const priceRateLimiter = createRateLimiter();

/**
 * Live spot price from the token's bonding-curve reserves. A token with
 * no recorded bonding curve (ingested before capture) or unreadable
 * reserves returns `status: 'unavailable'` with HTTP 200; an RPC outage
 * is a 503 so the client can distinguish "no price exists" from
 * "price check failed".
 */
export async function GET(
  request: Request,
  { mint }: Record<string, string>,
): Promise<Response> {
  const callerKey =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const nowMs = Date.now();
  if (!priceRateLimiter.allow(callerKey, nowMs)) {
    return Response.json(
      {
        error: {
          code: 'RATE_LIMITED',
          message: 'Price checks are limited. Please wait and try again.',
        },
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(priceRateLimiter.retryAfterSeconds(callerKey, nowMs)),
        },
      },
    );
  }

  if (!mintPattern.test(mint)) {
    return Response.json(
      { error: { code: 'INVALID_MINT', message: 'The token address is invalid.' } },
      { status: 400 },
    );
  }

  try {
    const token = await getMarketToken(getDatabase().db, mint);
    if (!token) {
      return Response.json(
        { error: { code: 'TOKEN_NOT_FOUND', message: 'The token was not found.' } },
        { status: 404 },
      );
    }

    const unavailable = (bondingCurve: string | null): TokenPrice => ({
      mint,
      status: 'unavailable',
      spotSolPerToken: null,
      tokenDecimals: null,
      virtualSolLamports: null,
      virtualTokenAtomic: null,
      bondingCurve,
      observedAt: new Date().toISOString(),
    });

    if (!token.bondingCurve) {
      return Response.json(TokenPriceSchema.parse(unavailable(null)));
    }

    const rpc = new SolanaRpcClient(readServerConfig().SOLANA_RPC_HTTP_URL);
    const [curveAccount, tokenDecimals] = await Promise.all([
      rpc.getAccountInfoBase64(token.bondingCurve),
      rpc.getMintDecimals(mint),
    ]);

    // The reserves only count when the account is actually owned by the
    // Pump program and the mint decimals are readable.
    if (
      !curveAccount ||
      curveAccount.owner !== PUMP_PROGRAM_ADDRESS ||
      tokenDecimals === null
    ) {
      return Response.json(
        TokenPriceSchema.parse(unavailable(token.bondingCurve)),
      );
    }

    let reserves;
    try {
      reserves = decodeBondingCurveReserves(curveAccount.dataBase64);
    } catch {
      // Owned by the Pump program but unreadable: no usable price exists.
      return Response.json(
        TokenPriceSchema.parse(unavailable(token.bondingCurve)),
      );
    }
    // A graduated curve has migrated off the bonding curve and its
    // reserves are zeroed: report completion explicitly instead of a
    // generic unavailable, so clients can explain why no spot price
    // (or paper quote) applies.
    if (reserves.complete) {
      return Response.json(
        TokenPriceSchema.parse({
          mint,
          status: 'completed',
          spotSolPerToken: null,
          tokenDecimals,
          virtualSolLamports: reserves.virtualSolLamports.toString(),
          virtualTokenAtomic: reserves.virtualTokenAtomic.toString(),
          bondingCurve: token.bondingCurve,
          observedAt: new Date().toISOString(),
        } satisfies TokenPrice),
      );
    }

    const spot = spotSolPerToken(reserves, tokenDecimals);
    if (spot === null) {
      return Response.json(
        TokenPriceSchema.parse(unavailable(token.bondingCurve)),
      );
    }

    return Response.json(
      TokenPriceSchema.parse({
        mint,
        status: 'fresh',
        spotSolPerToken: spot,
        tokenDecimals,
        virtualSolLamports: reserves.virtualSolLamports.toString(),
        virtualTokenAtomic: reserves.virtualTokenAtomic.toString(),
        bondingCurve: token.bondingCurve,
        observedAt: new Date().toISOString(),
      } satisfies TokenPrice),
    );
  } catch (error) {
    const isRpcFailure = error instanceof SolanaRpcError;
    console.error(JSON.stringify({
      level: 'error',
      event: 'market.tokens.price.failed',
      errorName: error instanceof Error ? error.name : 'UnknownError',
      rpcFailure: isRpcFailure,
    }));
    return Response.json(
      {
        error: {
          code: 'PRICE_UNAVAILABLE',
          message: 'The token price is temporarily unavailable.',
        },
      },
      { status: 503 },
    );
  }
}
