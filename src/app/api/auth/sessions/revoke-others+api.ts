import { getAuthContext, requireSession } from '@/server/auth/http';
import { revokeOtherSessions } from '@/server/auth/service';

/** Revokes every session except the caller's current one (spec 0017 AC-5). */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  const { db } = getAuthContext();
  const revoked = await revokeOtherSessions(db, auth.session.userId, auth.session.sessionId);
  return Response.json({ revoked });
}
