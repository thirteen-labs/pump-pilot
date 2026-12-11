import { z } from 'zod';

/**
 * Public, user-safe system status contract (spec 0011).
 * Only coarse component states and check times — never hosts, credentials,
 * wallet addresses, raw errors, or internal metrics.
 */
export const ComponentStatusSchema = z.enum([
  'operational',
  'degraded',
  'unavailable',
  'unknown',
]);

export type ComponentStatus = z.infer<typeof ComponentStatusSchema>;

export const COMPONENT_IDS = ['api', 'database', 'marketWorker', 'solanaRpc'] as const;

export const ComponentHealthSchema = z.object({
  id: z.enum(COMPONENT_IDS),
  label: z.string().min(1).max(60),
  status: ComponentStatusSchema,
  checkedAt: z.string().datetime(),
});

export type ComponentHealth = z.infer<typeof ComponentHealthSchema>;

export const SystemStatusSchema = z.object({
  components: z.array(ComponentHealthSchema).length(COMPONENT_IDS.length),
  generatedAt: z.string().datetime(),
});

export type SystemStatus = z.infer<typeof SystemStatusSchema>;

export const COMPONENT_STATUS_LABELS: Record<ComponentStatus, string> = {
  operational: 'Operational',
  degraded: 'Degraded',
  unavailable: 'Unavailable',
  unknown: 'Unknown',
};

/**
 * Authenticated Activity feed (spec 0011). The server merges the signed-in
 * user's own execution records (paper fills) and cash movements into one
 * time-ordered, cursor-paged feed. Signal, risk-event, and service-incident
 * sources have no contract yet: they are reported `unavailable`, never
 * empty, until their owning features ship. Details are sanitized
 * label/value pairs built server-side — no raw logs or internal fields.
 */
export const ACTIVITY_CATEGORIES = [
  'execution',
  'cash',
  'signal',
  'risk_event',
  'service_incident',
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  execution: 'Executions',
  cash: 'Cash',
  signal: 'Signals',
  risk_event: 'Risk events',
  service_incident: 'Service incidents',
};

export const ActivityEventSchema = z.object({
  /** Stable public id: source namespace + source id, e.g. `paper_order:<uuid>`. */
  id: z.string().min(1).max(128),
  category: z.enum(ACTIVITY_CATEGORIES),
  /** Safe display type, e.g. `Paper buy`, `Cash deposit`. */
  type: z.string().min(1).max(60),
  /** Asset/strategy label when available (symbol or shortened mint). */
  label: z.string().nullable(),
  /** Outcome shown to the user, e.g. `Filled` for a paper execution. */
  status: z.string().min(1).max(60),
  occurredAt: z.string().datetime(),
  /** Signed SOL delta in lamports when the event moves cash/value. */
  amountLamports: z.string().regex(/^-?\d+$/).nullable(),
  mint: z.string().min(32).max(44).nullable(),
  /** Sanitized detail rows for the expanded view. */
  details: z.array(z.object({ label: z.string().max(40), value: z.string().max(200) })).max(8),
});
export type ActivityEvent = z.infer<typeof ActivityEventSchema>;

export const ActivitySourceSchema = z.object({
  category: z.enum(ACTIVITY_CATEGORIES),
  status: z.enum(['available', 'empty', 'unavailable']),
  /** Newest source event time represented, or the read time for an empty available source. */
  asOf: z.string().datetime().nullable(),
});
export type ActivitySource = z.infer<typeof ActivitySourceSchema>;

export const ActivityPageSchema = z.object({
  events: z.array(ActivityEventSchema),
  sources: z.array(ActivitySourceSchema).length(ACTIVITY_CATEGORIES.length),
  nextCursor: z.string().nullable(),
});
export type ActivityPage = z.infer<typeof ActivityPageSchema>;

/** A previously validated component state is stale 60s after its check. */
export const COMPONENT_STALE_AFTER_MS = 60_000;

export function isComponentStale(checkedAt: string, nowMs: number): boolean {
  const checkedMs = Date.parse(checkedAt);
  if (Number.isNaN(checkedMs)) return true;
  return nowMs - checkedMs > COMPONENT_STALE_AFTER_MS;
}
