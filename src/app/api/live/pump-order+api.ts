import { z } from 'zod';

import { authError, parseBody, requireSession } from '@/server/auth/http';
import { readServerConfig } from '@/server/config';
import { fetchPumpOrder } from '@/server/live/pump';
import { evaluateLiveOrderRisk } from '@/server/live/risk';
import { createRateLimiter } from '@/server/status/rate-limit';

const SOL_MINT = 'So11111111111111111111111111111111111111112';

const pumpOrderSchema = z.object({
  mint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The token address is invalid.'),
  side: z.enum(['buy', 'sell']),
  amount: z
    .string()
    .regex(/^[0-9]+(\.[0-9]+)?$/, 'Amount must be a positive decimal.')
    .refine((value) => Number(value) > 0, 'Amount must be greater than zero.'),
  denominatedInSol: z.boolean(),
  taker: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'The wallet address is invalid.'),
  slippage: z.number().min(0).max(100).optional().default(10),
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

  const parsed = await parseBody(request, pumpOrderSchema);
  if (!parsed.ok) return parsed.response;

  // Risk gate uses a synthetic input/output pair for the emergency stop
  // and basic validation. The amount is validated above.
  const syntheticInput = parsed.data.denominatedInSol ? SOL_MINT : parsed.data.mint;
  const syntheticOutput = parsed.data.denominatedInSol ? parsed.data.mint : SOL_MINT;
  const risk = evaluateLiveOrderRisk({
    emergencyStop: config.LIVE_TRADING_EMERGENCY_STOP,
    inputMint: syntheticInput,
    outputMint: syntheticOutput,
    amount: parsed.data.denominatedInSol
      ? String(Math.round(Number(parsed.data.amount) * 1_000_000_000))
      : '1',
  });
  if (!risk.allowed) {
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'live.order.rejected',
        userId: session.session.userId,
        code: risk.code,
        policyVersion: risk.policyVersion,
        provider: 'pump',
      }),
    );
    const status = risk.code === 'LIVE_EMERGENCY_STOP' ? 403 : 422;
    return authError(status, risk.code, risk.message);
  }

  try {
    const order = await fetchPumpOrder({
      publicKey: parsed.data.taker,
      action: parsed.data.side,
      mint: parsed.data.mint,
      amount: parsed.data.amount,
      denominatedInSol: parsed.data.denominatedInSol,
      slippage: parsed.data.slippage,
    });
    if (!order.transaction) {
      return authError(422, 'LIVE_ORDER_UNAVAILABLE', 'No live route is available for this trade.');
    }
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'live.order.prepared',
        userId: session.session.userId,
        provider: 'pump',
        policyVersion: risk.policyVersion,
      }),
    );
    return Response.json({
      mode: 'live',
      provider: 'pump',
      transaction: order.transaction,
      requestId: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Live trading is unavailable.';
    return authError(503, 'LIVE_UNAVAILABLE', message);
  }
}