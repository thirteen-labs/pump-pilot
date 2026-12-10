import { z } from 'zod';

import { DeviceInfoSchema } from '@/features/auth/contracts';
import { authError, getAuthContext, parseBody, rateLimitResponse } from '@/server/auth/http';
import { signIn } from '@/server/auth/service';

const SignInBodySchema = z.object({
  email: z.string().email().max(254),
  password: z.string(),
  device: DeviceInfoSchema.optional(),
});

/**
 * Verifies credentials (spec 0017 AC-3). Unknown email and wrong
 * password are the same generic 401; correct credentials on an
 * unverified account return a fresh verification challenge instead
 * of a session.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimitResponse(request);
  if (limited) return limited;

  const parsed = await parseBody(request, SignInBodySchema);
  if (!parsed.ok) return parsed.response;

  const { db, mailer } = getAuthContext();
  const result = await signIn(
    db,
    mailer,
    parsed.data.email,
    parsed.data.password,
    parsed.data.device ?? { name: '', platform: '' },
  );

  switch (result.kind) {
    case 'session':
      return Response.json(result.tokens);
    case 'verification-required':
      return Response.json({ verificationRequired: true, challenge: result.challenge });
    case 'email-unavailable':
      return authError(
        503,
        'EMAIL_UNAVAILABLE',
        'Email delivery is temporarily unavailable. Please try again later.',
      );
    case 'invalid-credentials':
      return authError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
  }
}
