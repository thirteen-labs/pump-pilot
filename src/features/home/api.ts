import { requestJson } from '../../services/data-api';

import { DashboardResponseSchema, type DashboardResponse } from './contracts';

/** One authenticated aggregate read (spec 0008 AC-9). GET retry policy applies. */
export function fetchDashboard(accessToken: string, signal?: AbortSignal): Promise<DashboardResponse> {
  return requestJson('/api/dashboard', DashboardResponseSchema, signal, {
    Authorization: `Bearer ${accessToken}`,
  });
}
