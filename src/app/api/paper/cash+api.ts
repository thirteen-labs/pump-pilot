import { z } from 'zod';

import { authError, parseBody, requireSession } from '@/server/auth/http';
import { PaperCashCreateSchema } from '@/features/portfolio/contracts';
import {
  createRequestPaperService,
  paperErrorResponse,
  paperRateLimitResponse,
} from '@/server/paper/http';

/**
 * `POST /api/paper/cash` — deposit or withdraw paper SOL against the
 * ledger (spec 0018 AC4). Idempotent by client key; withdrawals cannot
 * take the cash balance negative.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = paperRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const parsed = await parseBody(request, PaperCashCreateSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await createRequestPaperService().moveCash(
      session.session.userId,
      parsed.data,
    );
    return Response.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return paperErrorResponse(error, 'paper.cash.create.failed');
  }
}

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(256).optional(),
});

/**
 * `GET /api/paper/cash` — paginated cash movement history, newest first,
 * so signed-in Activity can explain balance changes (deposits and
 * withdrawals), not just order fills.
 */
export async function GET(request: Request): Promise<Response> {
  const limited = paperRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const url = new URL(request.url);
  const query = listQuerySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
  });
  if (!query.success) {
    return authError(400, 'INVALID_QUERY', 'The cash list query is invalid.');
  }

  try {
    const page = await createRequestPaperService().listCashMovements(session.session.userId, {
      limit: query.data.limit,
      cursor: query.data.cursor,
    });
    return Response.json(page);
  } catch (error) {
    return paperErrorResponse(error, 'paper.cash.list.failed');
  }
}
