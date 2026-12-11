import { z } from 'zod';

import { authError, requireSession } from '@/server/auth/http';
import {
  createRequestLiveService,
  liveErrorResponse,
  liveRateLimitResponse,
} from '@/server/live/http';

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(512).optional(),
  assetMint: z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
    .optional(),
});

/**
 * `GET /api/portfolios/live/history` — finalized Live activity, newest
 * first, optionally filtered to one asset (spec 0006 AC-6). Network
 * fees are their own rows; amounts are exact signed integer strings.
 */
export async function GET(request: Request): Promise<Response> {
  const limited = liveRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const url = new URL(request.url);
  const query = historyQuerySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
    assetMint: url.searchParams.get('assetMint') ?? undefined,
  });
  if (!query.success) {
    return authError(400, 'INVALID_QUERY', 'The Live history query is invalid.');
  }

  try {
    const page = await createRequestLiveService().listLiveHistory(session.session.userId, {
      limit: query.data.limit,
      cursor: query.data.cursor,
      assetMint: query.data.assetMint,
    });
    return Response.json(page);
  } catch (error) {
    return liveErrorResponse(error, 'live.history.list.failed');
  }
}
