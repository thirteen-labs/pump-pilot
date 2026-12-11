import { authError, callerKey } from '../auth/http';
import { readServerConfig } from '../config';
import { getDatabase } from '../database/client';
import { SolanaRpcClient, SolanaRpcError } from '../market/solana-rpc';
import { readTokenSpotPrice } from '../market/spot-price';
import { createPaperService } from '../paper/service';
import { createRateLimiter } from '../status/rate-limit';
import { createDashboardService, type DashboardService } from './service';

/**
 * Shared plumbing for the dashboard route (spec 0008): one service factory
 * and one per-caller limiter. Valuation reads cost one RPC call per held
 * position, so the limiter matches the price route (burst 10, refill
 * 30/minute) rather than the looser status limiter.
 */

const dashboardRateLimiter = createRateLimiter();

export function dashboardRateLimitResponse(request: Request): Response | null {
  const key = callerKey(request);
  const nowMs = Date.now();
  if (dashboardRateLimiter.allow(key, nowMs)) return null;
  return authError(429, 'RATE_LIMITED', 'Too many dashboard requests. Please wait and try again.', {
    'Retry-After': String(dashboardRateLimiter.retryAfterSeconds(key, nowMs)),
  });
}

export function createRequestDashboardService(): DashboardService {
  const { db } = getDatabase();
  const rpc = new SolanaRpcClient(readServerConfig().SOLANA_RPC_HTTP_URL);
  const readSpotPrice = (token: Parameters<typeof readTokenSpotPrice>[0]) =>
    readTokenSpotPrice(token, rpc);
  return createDashboardService({
    db,
    paper: createPaperService({ db, readSpotPrice }),
    readSpotPrice,
  });
}

/** Maps unexpected failures to the standard envelope; per-section
 * failures are already handled inside the service as unavailable. */
export function dashboardErrorResponse(error: unknown, event: string): Response {
  console.error(JSON.stringify({
    level: 'error',
    event,
    rpcFailure: error instanceof SolanaRpcError,
    errorName: error instanceof Error ? error.name : 'UnknownError',
  }));
  return authError(503, 'DASHBOARD_UNAVAILABLE', 'Dashboard data is temporarily unavailable.');
}
