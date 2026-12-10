import { z } from 'zod';

import { authError, getAuthContext, parseBody, rateLimitResponse } from '@/server/auth/http';
import { passwordPolicyError } from '@/server/auth/password';
import { registerAccount } from '@/server/auth/service';

const RegisterBodySchema = z.object({
  email: z.string().email().max(254),
  password: z.string(),
});

/**
 * Creates an unverified account and emails a verification code
 * (spec 0017 AC-1). Existing emails get the generic accepted shape —
 * the response never reveals whether an account already exists.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimitResponse(request);
  if (limited) return limited;

  const parsed = await parseBody(request, RegisterBodySchema);
  if (!parsed.ok) return parsed.response;

  const policyError = passwordPolicyError(parsed.data.password);
  if (policyError) return authError(400, 'VALIDATION_FAILED', policyError);

  const { db, mailer } = getAuthContext();
  const result = await registerAccount(db, mailer, parsed.data.email, parsed.data.password);

  switch (result.kind) {
    case 'challenge':
      return Response.json(
        { verificationRequired: true, challenge: result.challenge },
        { status: 201 },
      );
    case 'accepted-existing':
      return Response.json({ accepted: true });
    case 'email-unavailable':
      return authError(
        503,
        'EMAIL_UNAVAILABLE',
        'Email delivery is temporarily unavailable. Please try again later.',
      );
  }
}
