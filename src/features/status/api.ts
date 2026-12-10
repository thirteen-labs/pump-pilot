import { requestJson } from '@/services/data-api';

import { SystemStatusSchema, type SystemStatus } from './contracts';

export function fetchSystemStatus(signal?: AbortSignal): Promise<SystemStatus> {
  return requestJson('/api/health/status', SystemStatusSchema, signal);
}
