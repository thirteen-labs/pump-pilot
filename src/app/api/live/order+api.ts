import { z } from 'zod';

import { authError, parseBody, requireSession } from '@/server/auth/http';
import { readServerConfig } from '@/server/config';
import { fetchJupiterOrder } from '@/server/live/jupiter';
import { evaluateLiveOrderRisk } from '@/server/live/risk';
import { createRateLimiter } from '@/server/status/rate-limit';

const liveOrderSchema = z.object({
  inputMint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The input mint is invalid.'),
  outputMint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The output mint is invalid.'),
  amount: z.string().regex(/^\d+$/, 'Amount must be an integer string.'),
  taker: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The wallet address is invalid.'),
});

const limiter = createRateLimiter(10, 10);

export async function POST(request: Request): Promise<Response> {
  const config = readServerConfig();
  if (!config.LIVE_TRADING_ENABLED) {
    return authError(403, 'LIVE_TRADING_DISABLED', 'Live trading is disabled.');
  }

  const key = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  if (!limiter.allow(key, now)) {
    return authError(429, 'RATE_LIMITED', 'Too many live requests. Please wait and try again.', {
      'Retry-After': String(limiter.retryAfterSeconds(key, now)),
    });
  }

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const parsed = await parseBody(request, liveOrderSchema);
  if (!parsed.ok) return parsed.response;

  const risk = evaluateLiveOrderRisk({
    emergencyStop: config.LIVE_TRADING_EMERGENCY_STOP,
    inputMint: parsed.data.inputMint,
    outputMint: parsed.data.outputMint,
    amount: parsed.data.amount,
  });
  if (!risk.allowed) {
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'live.order.rejected',
        userId: session.session.userId,
        code: risk.code,
        policyVersion: risk.policyVersion,
        inputMint: parsed.data.inputMint,
        outputMint: parsed.data.outputMint,
      }),
    );
    const status = risk.code === 'LIVE_EMERGENCY_STOP' ? 403 : 422;
    return authError(status, risk.code, risk.message);
  }

  try {
    const order = await fetchJupiterOrder(parsed.data);
    if (!order.transaction) {
      return authError(422, 'LIVE_ORDER_UNAVAILABLE', 'No live route is available for this trade.');
    }
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'live.order.prepared',
        userId: session.session.userId,
        provider: 'jupiter',
        policyVersion: risk.policyVersion,
        inputMint: parsed.data.inputMint,
        outputMint: parsed.data.outputMint,
        requestId: order.requestId,
      }),
    );
    return Response.json({
      mode: 'live',
      provider: 'jupiter',
      transaction: order.transaction,
      requestId: order.requestId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Live trading is unavailable.';
    return authError(503, 'LIVE_UNAVAILABLE', message);
  }
}