import { z } from 'zod';

/**
 * Shared server paper-trading contracts (spec 0018). Exact integer
 * decimal strings end to end — never JSON numbers for money. Version
 * one charges zero swap fee and says so in every order response;
 * real fees and slippage belong to feature #20.
 */

const MAX_UINT64 = 18_446_744_073_709_551_615n;

const positiveAtomicString = z
  .string()
  .regex(/^\d{1,20}$/, 'Amount must be an exact integer string.')
  .refine(
    (value) => /^\d+$/.test(value) && BigInt(value) > 0n,
    'Amount must be greater than zero.',
  )
  .refine(
    (value) => /^\d+$/.test(value) && BigInt(value) <= MAX_UINT64,
    'Amount exceeds the supported maximum.',
  );

export const paperIdempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9._:-]{8,128}$/, 'Idempotency key must be 8-128 characters.');

export const PaperOrderCreateSchema = z.object({
  idempotencyKey: paperIdempotencyKeySchema,
  mint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The token address is invalid.'),
  side: z.enum(['buy', 'sell']),
  /** Buy amount in lamports. Required for buys, forbidden for sells. */
  solLamports: positiveAtomicString.optional(),
  /** Sell amount in token atomic units. Required for sells, forbidden for buys. */
  tokenAtomic: positiveAtomicString.optional(),
});
export type PaperOrderCreate = z.infer<typeof PaperOrderCreateSchema>;

export const PaperCashCreateSchema = z.object({
  idempotencyKey: paperIdempotencyKeySchema,
  direction: z.enum(['deposit', 'withdraw']),
  amountLamports: positiveAtomicString,
});
export type PaperCashCreate = z.infer<typeof PaperCashCreateSchema>;

export const PaperOrderResultSchema = z.object({
  id: z.string().uuid(),
  idempotencyKey: z.string(),
  mint: z.string().min(32).max(44),
  side: z.enum(['buy', 'sell']),
  status: z.literal('filled'),
  tokenQuantityAtomic: z.string().regex(/^\d+$/),
  tokenDecimals: z.number().int().min(0).max(18),
  grossSolLamports: z.string().regex(/^\d+$/),
  swapFeeLamports: z.literal('0'),
  feeModel: z.literal('zero-swap-fee-v1'),
  spotSolPerToken: z.string().nullable(),
  virtualSolLamports: z.string().regex(/^\d+$/).nullable(),
  virtualTokenAtomic: z.string().regex(/^\d+$/).nullable(),
  bondingCurve: z.string().min(32).max(44).nullable(),
  occurredAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  duplicate: z.boolean(),
});
export type PaperOrderResult = z.infer<typeof PaperOrderResultSchema>;

export const PaperCashResultSchema = z.object({
  idempotencyKey: z.string(),
  direction: z.enum(['deposit', 'withdraw']),
  amountLamports: z.string().regex(/^\d+$/),
  cashLamports: z.string().regex(/^-?\d+$/),
  occurredAt: z.string().datetime(),
  duplicate: z.boolean(),
});
export type PaperCashResult = z.infer<typeof PaperCashResultSchema>;

export const PaperPositionSchema = z.object({
  mint: z.string().min(32).max(44),
  symbol: z.string(),
  name: z.string(),
  tokenDecimals: z.number().int().min(0).max(18),
  quantityAtomic: z.string().regex(/^\d+$/),
  costBasisLamports: z.string().regex(/^\d+$/),
  realizedPnlLamports: z.string().regex(/^-?\d+$/),
});
export type PaperPositionView = z.infer<typeof PaperPositionSchema>;

export const PaperAccountSchema = z.object({
  mode: z.literal('paper'),
  cashLamports: z.string().regex(/^-?\d+$/),
  positions: z.array(PaperPositionSchema),
  swapFeeLamports: z.literal('0'),
  feeModel: z.literal('zero-swap-fee-v1'),
});
export type PaperAccount = z.infer<typeof PaperAccountSchema>;

export const PaperOrderPageSchema = z.object({
  orders: z.array(PaperOrderResultSchema),
  nextCursor: z.string().nullable(),
});
export type PaperOrderPage = z.infer<typeof PaperOrderPageSchema>;

/**
 * One recorded paper cash movement (deposit/withdrawal) from the ledger.
 * `amountLamports` is always the positive moved amount; direction says
 * which way it went. Used by the signed-in Activity lists so balance
 * changes have a matching history row.
 */
export const PaperCashMovementSchema = z.object({
  idempotencyKey: z.string(),
  direction: z.enum(['deposit', 'withdraw']),
  amountLamports: z.string().regex(/^\d+$/),
  occurredAt: z.string().datetime(),
});
export type PaperCashMovement = z.infer<typeof PaperCashMovementSchema>;

export const PaperCashPageSchema = z.object({
  movements: z.array(PaperCashMovementSchema),
  nextCursor: z.string().nullable(),
});
export type PaperCashPage = z.infer<typeof PaperCashPageSchema>;

/**
 * Live wallet tracking contracts (spec 0006 AC-4): read-only tracking of
 * one public wallet address. Quantities are exact signed integer
 * strings; SOL values are decimal strings, null when unknown — never
 * zero-filled. The app never holds keys and never signs.
 */
export const LiveWalletSetSchema = z.object({
  walletAddress: z.string().min(32).max(44),
});
export type LiveWalletSet = z.infer<typeof LiveWalletSetSchema>;

export const LIVE_SYNC_STATES = [
  'not_started',
  'queued',
  'running',
  'ready',
  'incomplete',
  'failed',
] as const;
export const LiveSyncStateSchema = z.enum(LIVE_SYNC_STATES);
export type LiveSyncState = z.infer<typeof LiveSyncStateSchema>;

export const BASIS_STATUSES = ['known', 'partial', 'unknown'] as const;
export const BasisStatusSchema = z.enum(BASIS_STATUSES);
export type BasisStatus = z.infer<typeof BasisStatusSchema>;

export const LiveSyncResultSchema = z.object({
  jobId: z.string().uuid().nullable(),
  syncState: LiveSyncStateSchema,
  walletAddress: z.string().min(32).max(44).nullable(),
  lastSyncRequestedAt: z.string().datetime().nullable(),
  lastSyncedAt: z.string().datetime().nullable(),
});
export type LiveSyncResult = z.infer<typeof LiveSyncResultSchema>;

const signedAtomic = z.string().regex(/^-?\d+$/);
const solDecimal = z.string().regex(/^-?\d+(\.\d{1,9})?$/);

export const LivePositionSchema = z.object({
  normalizedMint: z.string().min(1),
  sourceMint: z.string().min(32).max(44).nullable(),
  symbol: z.string(),
  name: z.string(),
  tokenDecimals: z.number().int().min(0).max(18),
  quantityAtomic: signedAtomic,
  quantity: z.string(),
  costBasisStatus: BasisStatusSchema,
  knownCostBasisSol: solDecimal.nullable(),
  unknownBasisQuantityAtomic: z.string().regex(/^\d+$/),
  realizedPnlStatus: BasisStatusSchema,
  realizedPnlSol: solDecimal.nullable(),
  marketValueSol: solDecimal.nullable(),
  unrealizedPnlStatus: BasisStatusSchema,
  unrealizedPnlSol: solDecimal.nullable(),
  priceStatus: z.enum(['fresh', 'stale', 'unpriced']),
  priceObservedAt: z.string().datetime().nullable(),
});
export type LivePosition = z.infer<typeof LivePositionSchema>;

export const LivePositionsPageSchema = z.object({
  mode: z.literal('live'),
  walletAddress: z.string().min(32).max(44).nullable(),
  syncState: LiveSyncStateSchema,
  lastSyncedAt: z.string().datetime().nullable(),
  positions: z.array(LivePositionSchema),
  nextCursor: z.string().nullable(),
});
export type LivePositionsPage = z.infer<typeof LivePositionsPageSchema>;

export const LIVE_ACTIVITY_TYPES = [
  'buy',
  'sell',
  'transfer_in',
  'transfer_out',
  'network_fee',
  'unknown',
] as const;

export const LiveActivityItemSchema = z.object({
  id: z.string().uuid(),
  activityType: z.enum(LIVE_ACTIVITY_TYPES),
  normalizedMint: z.string().min(1),
  sourceMint: z.string().min(32).max(44).nullable(),
  tokenDecimals: z.number().int().min(0).max(18),
  quantityDeltaAtomic: signedAtomic,
  valueSolLamports: z.string().regex(/^\d+$/).nullable(),
  swapFeeLamports: z.string().regex(/^\d+$/).nullable(),
  timestamp: z.string().datetime(),
  basisStatus: z.enum(['known', 'unknown', 'not_applicable']),
});
export type LiveActivityItem = z.infer<typeof LiveActivityItemSchema>;

export const LiveHistoryPageSchema = z.object({
  activity: z.array(LiveActivityItemSchema),
  nextCursor: z.string().nullable(),
});
export type LiveHistoryPage = z.infer<typeof LiveHistoryPageSchema>;

/**
 * Assisted live trading contracts (spec 0021). The server returns an
 * unsigned transaction; the wallet signs it on device.
 */
export const LiveOrderCreateSchema = z.object({
  inputMint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The input mint is invalid.'),
  outputMint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The output mint is invalid.'),
  amount: z.string().regex(/^\d+$/, 'Amount must be an integer string.'),
  taker: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The wallet address is invalid.'),
});
export type LiveOrderCreate = z.infer<typeof LiveOrderCreateSchema>;

export const LiveOrderResultSchema = z.object({
  mode: z.literal('live'),
  provider: z.string().min(1),
  transaction: z.string().min(1),
  requestId: z.string().nullable(),
});
export type LiveOrderResult = z.infer<typeof LiveOrderResultSchema>;

export const LivePumpOrderCreateSchema = z.object({
  mint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The token address is invalid.'),
  side: z.enum(['buy', 'sell']),
  amount: z
    .string()
    .regex(/^\d+(\.\d+)?$/, 'Amount must be a positive decimal.')
    .refine((value) => Number(value) > 0, 'Amount must be greater than zero.'),
  denominatedInSol: z.boolean(),
  taker: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The wallet address is invalid.'),
  slippage: z.number().min(0).max(100).optional(),
});
export type LivePumpOrderCreate = z.infer<typeof LivePumpOrderCreateSchema>;

/**
 * Assisted live order reconciliation contracts (spec 0021). After the
 * wallet sends, the client reports the signature; the server polls its
 * on-chain status into a terminal state.
 */
export const LiveSignatureReportSchema = z.object({
  signature: z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{64,96}$/, 'The transaction signature is invalid.'),
  provider: z.enum(['jupiter', 'pump']),
  requestId: z.string().max(128).nullable().optional(),
});
export type LiveSignatureReport = z.infer<typeof LiveSignatureReportSchema>;

export const LIVE_ORDER_STATES = ['submitted', 'confirmed', 'failed', 'unknown'] as const;
export const LiveOrderStateSchema = z.enum(LIVE_ORDER_STATES);
export type LiveOrderState = z.infer<typeof LiveOrderStateSchema>;

export const LiveOrderRecordSchema = z.object({
  id: z.string().uuid(),
  provider: z.enum(['jupiter', 'pump']),
  signature: z.string().min(1),
  requestId: z.string().nullable(),
  status: LiveOrderStateSchema,
  errorMessage: z.string().nullable(),
  slot: z.number().int().nonnegative().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type LiveOrderRecord = z.infer<typeof LiveOrderRecordSchema>;

export const LiveOrdersPageSchema = z.object({
  orders: z.array(LiveOrderRecordSchema),
});
export type LiveOrdersPage = z.infer<typeof LiveOrdersPageSchema>;
