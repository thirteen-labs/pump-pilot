import { requireSession } from '@/server/auth/http';
import {
  createRequestTrackedService,
  trackedErrorResponse,
  trackedRateLimitResponse,
} from '@/server/tracked/http';

/**
 * `GET /api/tracked-wallets/{id}` — one owned entry with its full
 * snapshot. `DELETE` always returns 204, including repeats and ids
 * the caller does not own, so existence never leaks (spec 0020 AC-9).
 */
export async function GET(
  request: Request,
  { id }: Record<string, string>,
): Promise<Response> {
  const limited = trackedRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    const entry = await createRequestTrackedService().getWallet(session.session.userId, id);
    return Response.json(entry);
  } catch (error) {
    return trackedErrorResponse(error, 'tracked.get.failed');
  }
}

export async function DELETE(
  request: Request,
  { id }: Record<string, string>,
): Promise<Response> {
  const limited = trackedRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    await createRequestTrackedService().deleteWallet(session.session.userId, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return trackedErrorResponse(error, 'tracked.delete.failed');
  }
}
