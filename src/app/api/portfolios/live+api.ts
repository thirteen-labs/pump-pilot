import { z } from 'zod';

import { authError, requireSession } from '@/server/auth/http';
import {
  createRequestLiveService,
  liveErrorResponse,
  liveRateLimitResponse,
} from '@/server/live/http';

const positionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(256).optional(),
});

/**
 * `GET /api/portfolios/live` — derived Live positions with basis
 * statuses, latest spot valuation where supported, and the sync state
 * (spec 0006 AC-4/AC-6). Empty portfolios return 200 with no positions.
 * `DELETE` removes the whole Live portfolio (idempotent, 204).
 */
export async function GET(request: Request): Promise<Response> {
  const limited = liveRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const url = new URL(request.url);
  const query = positionsQuerySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
  });
  if (!query.success) {
    return authError(400, 'INVALID_QUERY', 'The Live positions query is invalid.');
  }

  try {
    const page = await createRequestLiveService().getLivePositions(session.session.userId, {
      limit: query.data.limit,
      cursor: query.data.cursor,
    });
    return Response.json(page);
  } catch (error) {
    return liveErrorResponse(error, 'live.positions.list.failed');
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const limited = liveRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    await createRequestLiveService().deleteLivePortfolio(session.session.userId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return liveErrorResponse(error, 'live.portfolio.delete.failed');
  }
}
