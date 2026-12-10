import { z } from 'zod';

export const MarketTokenSchema = z.object({
  mint: z.string().min(32).max(44),
  /** Pump.fun bonding-curve account; null for rows ingested before capture. */
  bondingCurve: z.string().min(32).max(44).nullable(),
  name: z.string().min(1).max(100),
  symbol: z.string().min(1).max(20),
  creator: z.string().min(32).max(44),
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
