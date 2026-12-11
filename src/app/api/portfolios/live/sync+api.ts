import { requireSession } from '@/server/auth/http';
import {
  createRequestLiveService,
  liveErrorResponse,
  liveRateLimitResponse,
} from '@/server/live/http';

/**
 * `POST /api/portfolios/live/sync` — queue a fresh sync of the tracked
 * wallet, or return the already-active job (spec 0006 AC-7). Subject
 * to the one-minute request cooldown enforced by the service.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = liveRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    const result = await createRequestLiveService().requestSync(session.session.userId);
    return Response.json(result, { status: 202 });
  } catch (error) {
    return liveErrorResponse(error, 'live.sync.request.failed');
  }
}
