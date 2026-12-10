import { z } from 'zod';

import { getAuthContext, parseBody } from '@/server/auth/http';
import { consumePasswordReset } from '@/server/auth/service';

const ConsumeBodySchema = z.object({
  token: z.string().min(1),
});

/**
 * Reports token state without consuming it (spec 0017 AC-6):
 * 'valid' | 'invalid' | 'expired'.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = await parseBody(request, ConsumeBodySchema);
  if (!parsed.ok) return parsed.response;

  const { db } = getAuthContext();
  const result = await consumePasswordReset(db, parsed.data.token);
  return Response.json({ status: result.kind });
}
