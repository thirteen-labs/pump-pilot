import { authError, getAuthContext, requireSession } from '@/server/auth/http';
import { revokeOtherSession } from '@/server/auth/service';

/**
 * Revokes one other session of the caller (spec 0017 AC-5). The current
 * session cannot be revoked this way (use sign-out); unknown or foreign
 * IDs return the same generic 404.
 */
export async function DELETE(
  request: Request,
  { id }: Record<string, string>,
): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  if (id === auth.session.sessionId) {
    return authError(
      400,
      'CANNOT_REVOKE_CURRENT',
      'Use sign out to end the current session.',
    );
  }

  const { db } = getAuthContext();
  const revoked = await revokeOtherSession(db, auth.session.userId, id, auth.session.sessionId);
  if (!revoked) {
    return authError(404, 'SESSION_NOT_FOUND', 'Session not found.');
  }
  return new Response(null, { status: 204 });
}
