import { getAuthContext, requireSession } from '@/server/auth/http';
import { listSessions } from '@/server/auth/service';

/** Lists the caller's active sessions, current first (spec 0017 AC-5). */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  const { db } = getAuthContext();
  const sessions = await listSessions(db, auth.session.userId, auth.session.sessionId);
  return Response.json({ sessions });
}
