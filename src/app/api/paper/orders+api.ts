import { z } from 'zod';

import { authError, parseBody, requireSession } from '@/server/auth/http';
import { PaperOrderCreateSchema } from '@/features/portfolio/contracts';
import {
  createRequestPaperService,
  paperErrorResponse,
  paperRateLimitResponse,
} from '@/server/paper/http';

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(256).optional(),
});

/**
 * `POST /api/paper/orders` — idempotent paper order priced from the
 * live bonding-curve spot read (spec 0018). First fill: 201. Identical
 * retry: 200 with `duplicate: true`. Reused key with different values:
 * 409. Graduated/unpriceable tokens and insufficient cash/position are
 * explicit 422s and write nothing.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = paperRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const parsed = await parseBody(request, PaperOrderCreateSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const order = await createRequestPaperService().createOrder(
      session.session.userId,
      parsed.data,
    );
    return Response.json(order, { status: order.duplicate ? 200 : 201 });
  } catch (error) {
    return paperErrorResponse(error, 'paper.orders.create.failed');
  }
}

/** `GET /api/paper/orders` — paginated order history, newest first. */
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
    return authError(400, 'INVALID_QUERY', 'The order list query is invalid.');
  }

  try {
    const page = await createRequestPaperService().listOrders(session.session.userId, {
      limit: query.data.limit,
      cursor: query.data.cursor,
    });
    return Response.json(page);
  } catch (error) {
    return paperErrorResponse(error, 'paper.orders.list.failed');
  }
}
