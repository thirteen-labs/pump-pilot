import { authError, callerKey } from '../auth/http';
import { getDatabase } from '../database/client';
import { safeErrorMessage } from '../logging';
import { createRateLimiter } from '../status/rate-limit';
import { createTrackedService, TrackedServiceError, type TrackedService } from './service';

/**
 * Shared plumbing for watched wallet routes (spec 0020): one service
 * factory, the shared per caller limiter (burst 10, refill 30 per
 * minute), and the house error envelope.
 */

const trackedRateLimiter = createRateLimiter();

export function trackedRateLimitResponse(request: Request): Response | null {
  const key = callerKey(request);
  const nowMs = Date.now();
  if (trackedRateLimiter.allow(key, nowMs)) return null;
  return authError(429, 'RATE_LIMITED', 'Too many tracked wallet requests. Please wait and try again.', {
    'Retry-After': String(trackedRateLimiter.retryAfterSeconds(key, nowMs)),
  });
}

export function createRequestTrackedService(): TrackedService {
  const { db } = getDatabase();
  return createTrackedService({ db });
}

export function trackedErrorResponse(error: unknown, event: string): Response {
  if (error instanceof TrackedServiceError) {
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
  console.error(JSON.stringify({
    level: 'error',
    event,
    errorName: error instanceof Error ? error.name : 'UnknownError',
    message: safeErrorMessage(error),
  }));
  return authError(503, 'TRACKED_WALLET_UNAVAILABLE', 'Tracked wallets are unavailable.');
}
