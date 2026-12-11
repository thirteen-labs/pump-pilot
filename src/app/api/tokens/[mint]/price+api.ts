import { readServerConfig } from '@/server/config';
import { getDatabase } from '@/server/database/client';
import { SolanaRpcClient, SolanaRpcError } from '@/server/market/solana-rpc';
import { readTokenSpotPrice } from '@/server/market/spot-price';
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

    const rpc = new SolanaRpcClient(readServerConfig().SOLANA_RPC_HTTP_URL);
    const price = await readTokenSpotPrice(token, rpc);
    return Response.json(price);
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
