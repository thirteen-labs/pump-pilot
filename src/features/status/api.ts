import { requestJson } from '@/services/data-api';

import {
  ActivityPageSchema,
  type ActivityCategory,
  type ActivityPage,
  type SystemStatus,
  SystemStatusSchema,
} from './contracts';

export function fetchSystemStatus(signal?: AbortSignal): Promise<SystemStatus> {
  return requestJson('/api/health/status', SystemStatusSchema, signal);
}

/**
 * One page of the signed-in Activity feed (spec 0011). Reads only — the
 * transport retry policy for GETs is fine here; mutations never use it.
 */
export function fetchActivity(
  accessToken: string,
  options: {
    limit?: number;
    cursor?: string;
    types?: ActivityCategory[];
    signal?: AbortSignal;
  } = {},
): Promise<ActivityPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 25));
  if (options.types?.length) params.set('types', options.types.join(','));
  if (options.cursor) params.set('cursor', options.cursor);
  return requestJson(`/api/status/activity?${params.toString()}`, ActivityPageSchema, options.signal, {
    Authorization: `Bearer ${accessToken}`,
  });
}
