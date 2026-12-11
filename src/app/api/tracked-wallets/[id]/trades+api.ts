import { z } from 'zod';

import { authError, requireSession } from '@/server/auth/http';
import {
  createRequestTrackedService,
  trackedErrorResponse,
  trackedRateLimitResponse,
} from '@/server/tracked/http';

const tradesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(512).optional(),
  assetMint: z
    .union([z.literal('SOL'), z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)])
    .optional(),
});

/**
 * `GET /api/tracked-wallets/{id}/trades` — paged saved trades with
 * their stored per entry basis status (spec 0020 AC-4/AC-5).
 */
export async function GET(
  request: Request,
  { id }: Record<string, string>,
): Promise<Response> {
  const limited = trackedRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const url = new URL(request.url);
  const query = tradesQuerySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
    assetMint: url.searchParams.get('assetMint') ?? undefined,
  });
  if (!query.success) {
    return authError(400, 'INVALID_QUERY', 'The tracked wallet trades query is invalid.');
  }

  try {
    const page = await createRequestTrackedService().listTrades(session.session.userId, id, {
      limit: query.data.limit,
      cursor: query.data.cursor,
      assetMint: query.data.assetMint,
    });
    return Response.json(page);
  } catch (error) {
    return trackedErrorResponse(error, 'tracked.trades.list.failed');
  }
}
