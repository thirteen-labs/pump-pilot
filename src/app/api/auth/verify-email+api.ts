import { z } from 'zod';

import { DeviceInfoSchema } from '@/features/auth/contracts';
import { authError, getAuthContext, parseBody, rateLimitResponse } from '@/server/auth/http';
import { verifyEmail } from '@/server/auth/service';

const VerifyEmailBodySchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string(),
  device: DeviceInfoSchema.optional(),
});

/**
 * Exchanges a valid 6-digit code for a session (spec 0017 AC-2).
 * Every failure is the same generic 401 — codes are never echoed.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimitResponse(request);
  if (limited) return limited;

  const parsed = await parseBody(request, VerifyEmailBodySchema);
  if (!parsed.ok) return parsed.response;

  const { db } = getAuthContext();
  const result = await verifyEmail(
    db,
    parsed.data.challengeId,
    parsed.data.code,
    parsed.data.device ?? { name: '', platform: '' },
  );

  if (result.kind === 'session') {
    return Response.json(result.tokens);
  }
  return authError(401, 'INVALID_CODE', 'Invalid or expired verification code.');
}
