import { authError, requireSession } from '@/server/auth/http';
import { getDatabase } from '@/server/database/client';
import { listLiveOrders, toLiveOrderView } from '@/server/live/orders';
import { safeErrorMessage } from '@/server/logging';
import { createRateLimiter } from '@/server/status/rate-limit';

const limiter = createRateLimiter(10, 10);
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;

function readLimit(request: Request): number {
  const raw = new URL(request.url).searchParams.get('limit');
  const parsed = raw === null ? Number.NaN : Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(Math.max(parsed, 1), MAX_LIMIT);
}

export async function GET(request: Request): Promise<Response> {
  const key = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  if (!limiter.allow(key, now)) {
    return authError(429, 'RATE_LIMITED', 'Too many live requests. Please wait and try again.', {
      'Retry-After': String(limiter.retryAfterSeconds(key, now)),
    });
  }

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  try {
    const rows = await listLiveOrders(getDatabase().db, session.session.userId, readLimit(request));
    return Response.json({ orders: rows.map(toLiveOrderView) });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'live.orders.list_failed',
        userId: session.session.userId,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: safeErrorMessage(error),
      }),
    );
    return authError(503, 'LIVE_UNAVAILABLE', 'Live orders are unavailable.');
  }
}
