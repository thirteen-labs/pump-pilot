import { requireSession } from '@/server/auth/http';
import {
  createRequestDashboardService,
  dashboardErrorResponse,
  dashboardRateLimitResponse,
} from '@/server/dashboard/http';

/**
 * `GET /api/dashboard` — the authenticated Home aggregate (spec 0008
 * AC-9). Read-only projection scoped to the session subject; signed-out
 * requests fail closed and no account data is exposed. Individual
 * source failures return HTTP 200 with that section unavailable.
 */
export async function GET(request: Request): Promise<Response> {
  const limited = dashboardRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    const dashboard = await createRequestDashboardService().getDashboard(session.session.userId);
    return Response.json(dashboard);
  } catch (error) {
    return dashboardErrorResponse(error, 'dashboard.failed');
  }
}
