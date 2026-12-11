import { z } from 'zod';

import { TrackedWalletAddSchema } from '@/features/tracked-wallet/contracts';
import { authError, parseBody, requireSession } from '@/server/auth/http';
import {
  createRequestTrackedService,
  trackedErrorResponse,
  trackedRateLimitResponse,
} from '@/server/tracked/http';

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(1024).optional(),
});

/**
 * `POST /api/tracked-wallets` — add a watched wallet by public address.
 * New entries return 201, duplicates return 200 with the existing
 * entry. `GET` lists entries in the spec 0020 AC-6 order.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = trackedRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const body = await parseBody(request, TrackedWalletAddSchema);
  if (!body.ok) return body.response;

  try {
    const { entry, created } = await createRequestTrackedService().addWallet(session.session.userId, body.data);
    return Response.json(entry, { status: created ? 201 : 200 });
  } catch (error) {
    return trackedErrorResponse(error, 'tracked.add.failed');
  }
}

export async function GET(request: Request): Promise<Response> {
  const limited = trackedRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const url = new URL(request.url);
  const query = listQuerySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
  });
  if (!query.success) {
    return authError(400, 'INVALID_QUERY', 'The tracked wallet list query is invalid.');
  }

  try {
    const page = await createRequestTrackedService().listWallets(session.session.userId, {
      limit: query.data.limit,
      cursor: query.data.cursor,
    });
    return Response.json(page);
  } catch (error) {
    return trackedErrorResponse(error, 'tracked.list.failed');
  }
}
