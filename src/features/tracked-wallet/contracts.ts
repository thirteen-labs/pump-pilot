import { z } from 'zod';
import { BASIS_STATUSES } from '../portfolio/contracts';

/**
 * Shared watched wallet contracts (spec 0020). Quantities are exact
 * signed integer strings. Realised profit is in lamports and stays
 * null when no closed portion has known basis. Unknown is never zero.
 */

export const TrackedWalletAddSchema = z.object({
  walletAddress: z.string().trim().min(32).max(44),
  label: z.string().trim().max(64).optional(),
});
export type TrackedWalletAdd = z.infer<typeof TrackedWalletAddSchema>;

export const TRACKED_SYNC_STATES = ['queued', 'running', 'ready', 'incomplete', 'failed'] as const;
export const TrackedSyncStateSchema = z.enum(TRACKED_SYNC_STATES);
export type TrackedSyncState = z.infer<typeof TrackedSyncStateSchema>;

export const BasisStatusSchema = z.enum(BASIS_STATUSES);
export type BasisStatus = z.infer<typeof BasisStatusSchema>;

const signedAtomic = z.string().regex(/^-?\d+$/);
const unsignedAtomic = z.string().regex(/^\d+$/);

export const TrackedWalletMetricsSchema = z.object({
  closedTradeCount: z.number().int().min(0),
  totalTradeCount: z.number().int().min(0),
  winCount: z.number().int().min(0),
  lossCount: z.number().int().min(0),
  realizedKnownLamports: signedAtomic.nullable(),
  basisStatus: BasisStatusSchema,
  averageHoldSeconds: z.number().int().min(0).nullable(),
  firstTradeAt: z.string().datetime().nullable(),
  lastTradeAt: z.string().datetime().nullable(),
  lastActiveAt: z.string().datetime().nullable(),
  eligible: z.boolean(),
  historyIncomplete: z.boolean(),
  computedAt: z.string().datetime(),
});
export type TrackedWalletMetrics = z.infer<typeof TrackedWalletMetricsSchema>;

export const TrackedWalletEntrySchema = z.object({
  id: z.string().uuid(),
  walletAddress: z.string().min(32).max(44),
  label: z.string().max(64).nullable(),
  syncState: TrackedSyncStateSchema,
  lastSyncRequestedAt: z.string().datetime().nullable(),
  lastSyncedAt: z.string().datetime().nullable(),
  metrics: TrackedWalletMetricsSchema,
});
export type TrackedWalletEntry = z.infer<typeof TrackedWalletEntrySchema>;

export const TrackedWalletListPageSchema = z.object({
  entries: z.array(TrackedWalletEntrySchema),
  nextCursor: z.string().nullable(),
});
export type TrackedWalletListPage = z.infer<typeof TrackedWalletListPageSchema>;

export const TrackedSyncResultSchema = z.object({
  jobId: z.string().uuid().nullable(),
  syncState: TrackedSyncStateSchema,
  walletAddress: z.string().min(32).max(44),
  lastSyncRequestedAt: z.string().datetime().nullable(),
  lastSyncedAt: z.string().datetime().nullable(),
});
export type TrackedSyncResult = z.infer<typeof TrackedSyncResultSchema>;

export const TRACKED_TRADE_ACTIVITY_TYPES = [
  'buy',
  'sell',
  'transfer_in',
  'transfer_out',
  'network_fee',
  'unknown',
] as const;

export const TrackedWalletTradeSchema = z.object({
  id: z.string().uuid(),
  activityType: z.enum(TRACKED_TRADE_ACTIVITY_TYPES),
  normalizedMint: z.string().min(1),
  sourceMint: z.string().min(32).max(44).nullable(),
  tokenDecimals: z.number().int().min(0).max(18),
  quantityDeltaAtomic: signedAtomic,
  valueSolLamports: unsignedAtomic.nullable(),
  swapFeeLamports: unsignedAtomic.nullable(),
  timestamp: z.string().datetime(),
  basisStatus: z.enum(['known', 'partial', 'unknown', 'not_applicable']),
  symbol: z.string(),
  name: z.string(),
});
export type TrackedWalletTrade = z.infer<typeof TrackedWalletTradeSchema>;

export const TrackedWalletTradesPageSchema = z.object({
  trades: z.array(TrackedWalletTradeSchema),
  nextCursor: z.string().nullable(),
});
export type TrackedWalletTradesPage = z.infer<typeof TrackedWalletTradesPageSchema>;
