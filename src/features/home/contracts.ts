import { z } from 'zod';

/**
 * Authenticated dashboard projection (spec 0008): one read-only aggregate
 * computed server-side from the subject's authoritative records. Each
 * section is independently `available` (with its own source `asOf`) or
 * `unavailable`; a missing metric is null inside an available section,
 * never zero. SOL values are exact decimal strings.
 *
 * Today the paper portfolio is the only account source, so `mode` is
 * always `paper` when the account section is available and `live` stays
 * unreachable until features #16/#21 exist. The bot/emergency/strategy
 * section has no source contract yet and is reported unavailable.
 */
export const SolDecimalStringSchema = z
  .string()
  .regex(/^-?[0-9]+(\.[0-9]{1,9})?$/, 'SOL value must be an exact decimal string.');

export function dashboardSectionSchema<T extends z.ZodTypeAny>(data: T) {
  return z.discriminatedUnion('status', [
    z.object({ status: z.literal('available'), asOf: z.string().datetime(), data }),
    z.object({ status: z.literal('unavailable'), asOf: z.null(), data: z.null() }),
  ]);
}

export const DashboardAccountDataSchema = z.object({
  mode: z.enum(['paper', 'live']).nullable(),
  balanceSol: SolDecimalStringSchema.nullable(),
  exposureSol: SolDecimalStringSchema.nullable(),
  realizedPnlSol: SolDecimalStringSchema.nullable(),
  unrealizedPnlSol: SolDecimalStringSchema.nullable(),
  dailyLossSol: SolDecimalStringSchema.nullable(),
});
export type DashboardAccountData = z.infer<typeof DashboardAccountDataSchema>;

export const DashboardBotDataSchema = z.object({
  state: z.string().nullable(),
  emergencyStopState: z.string().nullable(),
  activeStrategyCount: z.number().int().min(0).nullable(),
});
export type DashboardBotData = z.infer<typeof DashboardBotDataSchema>;

export const DashboardPositionPreviewSchema = z.object({
  normalizedMint: z.string().min(32).max(44),
  displayLabel: z.string().min(1),
  exposureSol: SolDecimalStringSchema.nullable(),
  unrealizedPnlSol: SolDecimalStringSchema.nullable(),
  valuationAsOf: z.string().datetime().nullable(),
});
export type DashboardPositionPreview = z.infer<typeof DashboardPositionPreviewSchema>;

export const DashboardActivityPreviewSchema = z.object({
  /** Stable composite of source type and source id. */
  eventId: z.string().min(1).max(160),
  eventType: z.string().min(1).max(60),
  tokenOrStrategyLabel: z.string().min(1),
  status: z.string().min(1).max(60),
  occurredAt: z.string().datetime(),
});
export type DashboardActivityPreview = z.infer<typeof DashboardActivityPreviewSchema>;

export const DashboardResponseSchema = z.object({
  generatedAt: z.string().datetime(),
  account: dashboardSectionSchema(DashboardAccountDataSchema),
  bot: dashboardSectionSchema(DashboardBotDataSchema),
  positions: dashboardSectionSchema(
    z.object({ items: z.array(DashboardPositionPreviewSchema).max(5) }),
  ),
  activity: dashboardSectionSchema(
    z.object({ items: z.array(DashboardActivityPreviewSchema).max(10) }),
  ),
});
export type DashboardResponse = z.infer<typeof DashboardResponseSchema>;
export type DashboardSectionWire<T> = z.infer<ReturnType<typeof dashboardSectionSchema<z.ZodType<T>>>>;
