import { authError, callerKey } from '../auth/http';
import { readServerConfig } from '../config';
import { getDatabase } from '../database/client';
import { safeErrorMessage } from '../logging';
import { SolanaRpcClient, SolanaRpcError } from '../market/solana-rpc';
import { readTokenSpotPrice } from '../market/spot-price';
import { createRateLimiter } from '../status/rate-limit';
import { createLiveService, LiveServiceError, type LiveService } from './service';

/**
 * Shared plumbing for Live portfolio routes (spec 0006): one service
 * factory, one per-caller limiter (burst 10, refill 30/minute, matching
 * the paper routes), and the house error envelope. The one-minute sync
 * cooldown itself is enforced in the service.
 */

const liveRateLimiter = createRateLimiter();

export function liveRateLimitResponse(request: Request): Response | null {
  const key = callerKey(request);
  const nowMs = Date.now();
  if (liveRateLimiter.allow(key, nowMs)) return null;
  return authError(429, 'RATE_LIMITED', 'Too many Live portfolio requests. Please wait and try again.', {
    'Retry-After': String(liveRateLimiter.retryAfterSeconds(key, nowMs)),
  });
}

export function createRequestLiveService(): LiveService {
  const { db } = getDatabase();
  const rpc = new SolanaRpcClient(readServerConfig().SOLANA_RPC_HTTP_URL);
  return createLiveService({
    db,
    readSpotPrice: (token) => readTokenSpotPrice(token, rpc),
  });
}

export function liveErrorResponse(error: unknown, event: string): Response {
  if (error instanceof LiveServiceError) {
    if (error.status >= 500) {
      console.error(JSON.stringify({
        level: 'error',
        event,
        code: error.code,
        errorName: error.name,
        message: safeErrorMessage(error),
      }));
    }
    return authError(error.status, error.code, error.message, error.retryAfterSeconds
      ? { 'Retry-After': String(error.retryAfterSeconds) }
      : undefined);
  }
  if (error instanceof SolanaRpcError) {
    console.error(JSON.stringify({
      level: 'error',
      event,
      errorName: error.name,
      message: safeErrorMessage(error),
      rpcFailure: true,
    }));
    return authError(503, 'LIVE_PRICE_UNAVAILABLE', 'Live valuation is temporarily unavailable. Try again.');
  }
  console.error(JSON.stringify({
    level: 'error',
    event,
    errorName: error instanceof Error ? error.name : 'UnknownError',
    message: safeErrorMessage(error),
  }));
  return authError(503, 'PORTFOLIO_UNAVAILABLE', 'Live portfolio is unavailable.');
}
