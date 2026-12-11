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
