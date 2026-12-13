import { z } from 'zod';

import { authError, parseBody, requireSession } from '@/server/auth/http';
import { getDatabase } from '@/server/database/client';
import {
  LiveSignatureConflictError,
  recordLiveOrderSignature,
  toLiveOrderView,
} from '@/server/live/orders';
import { safeErrorMessage } from '@/server/logging';
import { createRateLimiter } from '@/server/status/rate-limit';

const signatureReportSchema = z.object({
  signature: z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{64,96}$/, 'The transaction signature is invalid.'),
  provider: z.enum(['jupiter', 'pump']),
  requestId: z.string().max(128).nullable().optional(),
});

const limiter = createRateLimiter(10, 10);

export async function POST(request: Request): Promise<Response> {
  // Recording a submitted signature is deliberately not gated by
  // LIVE_TRADING_ENABLED or the emergency stop: past trades must stay
  // reconcilable even while new orders are paused.
  const key = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  if (!limiter.allow(key, now)) {
    return authError(429, 'RATE_LIMITED', 'Too many live requests. Please wait and try again.', {
      'Retry-After': String(limiter.retryAfterSeconds(key, now)),
    });
  }

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const parsed = await parseBody(request, signatureReportSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const row = await recordLiveOrderSignature(getDatabase().db, {
      userId: session.session.userId,
      provider: parsed.data.provider,
      signature: parsed.data.signature,
      requestId: parsed.data.requestId ?? null,
    });
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'live.order.recorded',
        userId: session.session.userId,
        provider: row.provider,
        status: row.status,
      }),
    );
    return Response.json(toLiveOrderView(row));
  } catch (error) {
    if (error instanceof LiveSignatureConflictError) {
      return authError(409, 'LIVE_SIGNATURE_CONFLICT', error.message);
    }
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'live.order.record_failed',
        userId: session.session.userId,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: safeErrorMessage(error),
      }),
    );
    return authError(503, 'LIVE_UNAVAILABLE', 'Live order recording is unavailable.');
  }
}
