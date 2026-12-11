import { requireSession } from '@/server/auth/http';
import {
  createRequestPaperService,
  paperErrorResponse,
  paperRateLimitResponse,
} from '@/server/paper/http';

/** `GET /api/paper/account` — cash + derived FIFO positions (spec 0018). */
export async function GET(request: Request): Promise<Response> {
  const limited = paperRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    const account = await createRequestPaperService().getAccount(session.session.userId);
    return Response.json(account);
  } catch (error) {
    return paperErrorResponse(error, 'paper.account.failed');
  }
}
