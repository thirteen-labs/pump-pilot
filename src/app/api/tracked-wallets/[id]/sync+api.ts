import { requireSession } from '@/server/auth/http';
import {
  createRequestTrackedService,
  trackedErrorResponse,
  trackedRateLimitResponse,
} from '@/server/tracked/http';

/**
 * `POST /api/tracked-wallets/{id}/sync` — precedence mirrors Live:
 * an active job is joined and returned first (200), the one minute
 * cooldown refuses with 429, otherwise a fresh job enqueues (202).
 */
export async function POST(
  request: Request,
  { id }: Record<string, string>,
): Promise<Response> {
  const limited = trackedRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    const { result, status } = await createRequestTrackedService().requestSync(session.session.userId, id);
    return Response.json(result, { status });
  } catch (error) {
    return trackedErrorResponse(error, 'tracked.sync.request.failed');
  }
}
