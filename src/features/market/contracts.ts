import { z } from 'zod';

export const MarketTokenSchema = z.object({
  mint: z.string().min(32).max(44),
  /** Pump.fun bonding-curve account; null for rows ingested before capture. */
  bondingCurve: z.string().min(32).max(44).nullable(),
  name: z.string().min(1).max(100),
  symbol: z.string().min(1).max(20),
  creator: z.string().min(32).max(44),
  /**
   * Mint/freeze authority and supply captured from the parsed SPL mint
   * account at ingestion (spec 0019). Null authority with riskCapturedAt
   * set means revoked; null riskCapturedAt means not captured yet.
   */
  mintAuthority: z.string().min(32).max(44).nullable(),
  freezeAuthority: z.string().min(32).max(44).nullable(),
  supplyAtomic: z.string().regex(/^\d+$/).nullable(),
  riskCapturedAt: z.string().datetime().nullable(),
  /**
   * Largest non-vault holder's share of supply in basis points, from
   * `getTokenLargestAccounts` with the bonding-curve vault excluded
   * (spec 0019 follow-up). Null until captured.
   */
  topHolderShareBps: z.number().int().min(0).max(10_000).nullable(),
  /** Accounts the RPC returned at capture (cap 20), not a holder count. */
  largestAccountsReturned: z.number().int().min(0).max(20).nullable(),
  holdersCapturedAt: z.string().datetime().nullable(),
  metadataUri: z.string().max(2_000),
  createdAtSeconds: z.string().regex(/^-?\d+$/),
  firstSeenAt: z.string().datetime(),
  firstSeenSlot: z.number().int().nonnegative(),
});

export type MarketToken = z.infer<typeof MarketTokenSchema>;

export const MarketTokenPageSchema = z.object({
  tokens: z.array(MarketTokenSchema),
  nextCursor: z.string().nullable(),
  /**
   * Exact matching-row count when the server provides one (creator
   * queries). Absent on the main feed, where the count is not computed.
   */
  totalCount: z.number().int().nonnegative().optional(),
});

export type MarketTokenPage = z.infer<typeof MarketTokenPageSchema>;
