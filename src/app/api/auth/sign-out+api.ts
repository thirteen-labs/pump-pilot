import { getAuthContext, requireSession } from '@/server/auth/http';
import { revokeSessionById } from '@/server/auth/service';

/** Revokes the caller's current session (spec 0017 AC-5). */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  const { db } = getAuthContext();
  await revokeSessionById(db, auth.session.sessionId);
  return new Response(null, { status: 204 });
}
