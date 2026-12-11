import type { MarketToken } from '../../features/market/contracts';
import { TokenPriceSchema, type TokenPrice } from '../../features/market/price';
import { PUMP_PROGRAM_ADDRESS } from './pump-program';
import { decodeBondingCurveReserves, spotSolPerToken } from './pricing';

/** RPC surface the spot read needs (structural subset of SolanaRpcClient). */
export interface SpotPriceRpc {
  getAccountInfoBase64(
    address: string,
  ): Promise<{ owner: string; dataBase64: string } | null>;
  getMintDecimals(mint: string): Promise<number | null>;
}

/**
 * Live spot price for one discovered token from its bonding-curve
 * reserves (spec 0016). Shared by the public price route and server
 * paper orders (spec 0018) so both price from identical reads:
 *
 * - no bonding curve recorded, wrong owner, unreadable reserves or a
 *   null spot ratio -> `status: 'unavailable'` with null values;
 * - graduated curve -> `status: 'completed'` with explicit reason;
 * - otherwise -> `status: 'fresh'` with virtual reserves observed.
 *
 * RPC transport failures throw (`SolanaRpcError`) for callers to map.
 */
export async function readTokenSpotPrice(
  token: MarketToken,
  rpc: SpotPriceRpc,
): Promise<TokenPrice> {
  const unavailable = (bondingCurve: string | null): TokenPrice => ({
    mint: token.mint,
    status: 'unavailable',
    spotSolPerToken: null,
    tokenDecimals: null,
    virtualSolLamports: null,
    virtualTokenAtomic: null,
    bondingCurve,
    observedAt: new Date().toISOString(),
  });

  if (!token.bondingCurve) {
    return TokenPriceSchema.parse(unavailable(null));
  }

  const [curveAccount, tokenDecimals] = await Promise.all([
    rpc.getAccountInfoBase64(token.bondingCurve),
    rpc.getMintDecimals(token.mint),
  ]);

  // The reserves only count when the account is actually owned by the
  // Pump program and the mint decimals are readable.
  if (
    !curveAccount ||
    curveAccount.owner !== PUMP_PROGRAM_ADDRESS ||
    tokenDecimals === null
  ) {
    return TokenPriceSchema.parse(unavailable(token.bondingCurve));
  }

  let reserves;
  try {
    reserves = decodeBondingCurveReserves(curveAccount.dataBase64);
  } catch {
    // Owned by the Pump program but unreadable: no usable price exists.
    return TokenPriceSchema.parse(unavailable(token.bondingCurve));
  }

  // A graduated curve has migrated off the bonding curve and its
  // reserves are zeroed: report completion explicitly instead of a
  // generic unavailable, so clients can explain why no spot price
  // (or paper quote) applies.
  if (reserves.complete) {
    return TokenPriceSchema.parse({
      mint: token.mint,
      status: 'completed',
      spotSolPerToken: null,
      tokenDecimals,
      virtualSolLamports: reserves.virtualSolLamports.toString(),
      virtualTokenAtomic: reserves.virtualTokenAtomic.toString(),
      bondingCurve: token.bondingCurve,
      observedAt: new Date().toISOString(),
    } satisfies TokenPrice);
  }

  const spot = spotSolPerToken(reserves, tokenDecimals);
  if (spot === null) {
    return TokenPriceSchema.parse(unavailable(token.bondingCurve));
  }

  return TokenPriceSchema.parse({
    mint: token.mint,
    status: 'fresh',
    spotSolPerToken: spot,
    tokenDecimals,
    virtualSolLamports: reserves.virtualSolLamports.toString(),
    virtualTokenAtomic: reserves.virtualTokenAtomic.toString(),
    bondingCurve: token.bondingCurve,
    observedAt: new Date().toISOString(),
  } satisfies TokenPrice);
}
