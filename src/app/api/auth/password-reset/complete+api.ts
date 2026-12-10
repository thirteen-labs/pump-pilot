import { z } from 'zod';

import { authError, getAuthContext, parseBody } from '@/server/auth/http';
import { passwordPolicyError } from '@/server/auth/password';
import { completePasswordReset } from '@/server/auth/service';

const CompleteBodySchema = z.object({
  token: z.string().min(1),
  newPassword: z.string(),
});

/**
 * Sets a new password from a single-use reset token and revokes every
 * session (spec 0017 AC-6). Invalid, expired, and consumed tokens get
 * the same generic 400. Success does not create a session.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = await parseBody(request, CompleteBodySchema);
  if (!parsed.ok) return parsed.response;

  const policyError = passwordPolicyError(parsed.data.newPassword);
  if (policyError) return authError(400, 'VALIDATION_FAILED', policyError);

  const { db } = getAuthContext();
  const result = await completePasswordReset(db, parsed.data.token, parsed.data.newPassword);
  if (result.kind !== 'ok') {
    return authError(
      400,
      'INVALID_TOKEN',
      'This password reset link is invalid or has expired. Request a new one.',
    );
  }
  return Response.json({ status: 'password-updated' });
}
