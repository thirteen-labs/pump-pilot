import { z } from 'zod';

import { authError, getAuthContext, parseBody, rateLimitResponse } from '@/server/auth/http';
import { resendVerification } from '@/server/auth/service';

const ResendBodySchema = z.object({
  challengeId: z.string().uuid(),
});

/**
 * Issues a fresh verification code for an outstanding challenge,
 * respecting the resend cooldown (spec 0017 AC-2).
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimitResponse(request);
  if (limited) return limited;

  const parsed = await parseBody(request, ResendBodySchema);
  if (!parsed.ok) return parsed.response;

  const { db, mailer } = getAuthContext();
  const result = await resendVerification(db, mailer, parsed.data.challengeId);

  switch (result.kind) {
    case 'challenge':
      return Response.json({ challenge: result.challenge });
    case 'email-unavailable':
      return authError(
        503,
        'EMAIL_UNAVAILABLE',
        'Email delivery is temporarily unavailable. Please try again later.',
      );
    case 'invalid':
      return authError(
        400,
        'INVALID_CHALLENGE',
        'This verification request is no longer valid. Sign in to request a new code.',
      );
  }
}
