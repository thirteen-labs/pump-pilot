import { parseBody, requireSession } from '@/server/auth/http';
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
