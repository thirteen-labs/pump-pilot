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

/** A previously validated component state is stale 60s after its check. */
export const COMPONENT_STALE_AFTER_MS = 60_000;

export function isComponentStale(checkedAt: string, nowMs: number): boolean {
  const checkedMs = Date.parse(checkedAt);
  if (Number.isNaN(checkedMs)) return true;
  return nowMs - checkedMs > COMPONENT_STALE_AFTER_MS;
}
