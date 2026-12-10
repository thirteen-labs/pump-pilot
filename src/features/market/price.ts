import { z } from 'zod';

import { requestJson } from '../../services/data-api';

/**
 * Spot price for a discovered token, read live from its Pump.fun
 * bonding-curve reserves by the server. `status: 'unavailable'` means
 * no usable price exists (no bonding curve recorded or unreadable
 * reserves) — values are null then, never zero-filled.
 * `status: 'completed'` means the curve has graduated off the bonding
 * curve: reserves are zeroed and no spot price applies.
 */
export const TokenPriceSchema = z.object({
  mint: z.string().min(32).max(44),
  status: z.enum(['fresh', 'unavailable', 'completed']),
  /** SOL per whole token as a decimal string, when fresh. */
  spotSolPerToken: z.string().nullable(),
  tokenDecimals: z.number().int().min(0).max(18).nullable(),
  virtualSolLamports: z.string().regex(/^\d+$/).nullable(),
  virtualTokenAtomic: z.string().regex(/^\d+$/).nullable(),
  bondingCurve: z.string().min(32).max(44).nullable(),
  observedAt: z.string().datetime(),
});

export type TokenPrice = z.infer<typeof TokenPriceSchema>;

export function fetchTokenPrice(
  mint: string,
  signal?: AbortSignal,
): Promise<TokenPrice> {
  return requestJson(
    `/api/tokens/${encodeURIComponent(mint)}/price`,
    TokenPriceSchema,
    signal,
  );
}

/**
 * Paper-quote estimates at the observed spot ratio (floor division).
 * The on-device paper model executes at these estimates with no swap
 * fee configured; the UI states that explicitly.
 */
export function estimateTokenAtomicForSol(
  price: TokenPrice,
  solLamports: bigint,
): bigint | null {
  if (price.status !== 'fresh' || !price.virtualSolLamports || !price.virtualTokenAtomic) {
    return null;
  }
  const virtualSol = BigInt(price.virtualSolLamports);
  if (virtualSol <= 0n) return null;
  return (solLamports * BigInt(price.virtualTokenAtomic)) / virtualSol;
}

export function estimateSolForTokenAtomic(
  price: TokenPrice,
  tokenAtomic: bigint,
): bigint | null {
  if (price.status !== 'fresh' || !price.virtualSolLamports || !price.virtualTokenAtomic) {
    return null;
  }
  const virtualToken = BigInt(price.virtualTokenAtomic);
  if (virtualToken <= 0n) return null;
  return (tokenAtomic * BigInt(price.virtualSolLamports)) / virtualToken;
}
