import { z } from 'zod';

import { getAuthContext, parseBody, rateLimitResponse } from '@/server/auth/http';
import { requestPasswordReset } from '@/server/auth/service';

const ResetRequestBodySchema = z.object({
  email: z.string().email().max(254),
});

/**
 * Always returns the same generic 200 (spec 0017 AC-6): the response
 * never reveals whether the email belongs to an account. When it does,
 * a single-use reset link is emailed.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimitResponse(request);
  if (limited) return limited;

  const parsed = await parseBody(request, ResetRequestBodySchema);
  if (!parsed.ok) return parsed.response;

  const { config, db, mailer } = getAuthContext();
  await requestPasswordReset(
    db,
    mailer,
    config.AUTH_PUBLIC_BASE_URL ?? '',
    parsed.data.email,
  );
  return Response.json({ accepted: true });
}
