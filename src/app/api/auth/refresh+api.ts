import { z } from 'zod';

import { DeviceInfoSchema } from '@/features/auth/contracts';
import { authError, getAuthContext, parseBody } from '@/server/auth/http';
import { refreshSession } from '@/server/auth/service';

const RefreshBodySchema = z.object({
  refreshToken: z.string().min(1),
  device: DeviceInfoSchema.optional(),
});

/**
 * Rotates a refresh token into a fresh token pair (spec 0017 AC-4).
 * Presenting an already-rotated token revokes the session (reuse
 * detection in the service) and returns the same generic 401.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = await parseBody(request, RefreshBodySchema);
  if (!parsed.ok) return parsed.response;

  const { db } = getAuthContext();
  const result = await refreshSession(
    db,
    parsed.data.refreshToken,
    parsed.data.device ?? { name: '', platform: '' },
  );

  if (result.kind === 'session') {
    return Response.json(result.tokens);
  }
  return authError(401, 'SESSION_INVALID', 'Your session is no longer valid. Sign in again.');
}
