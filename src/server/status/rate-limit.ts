/**
 * Minimal per-caller token bucket for the public status endpoint
 * (spec 0011: 30 requests/minute per caller, burst of 10).
 * In-memory per process — the server is a single Node process.
 */
export type RateLimiter = {
  /** Returns true when the request may proceed. */
  allow(key: string, nowMs: number): boolean;
  /** Seconds until at least one token is available again for this key. */
  retryAfterSeconds(key: string, nowMs: number): number;
};

const BURST = 10;
const REFILL_PER_MINUTE = 30;

export function createRateLimiter(
  burst: number = BURST,
  refillPerMinute: number = REFILL_PER_MINUTE,
): RateLimiter {
  const buckets = new Map<string, { tokens: number; updatedAtMs: number }>();
  const refillPerMs = refillPerMinute / 60_000;

  function refill(key: string, nowMs: number): { tokens: number; updatedAtMs: number } {
    const existing = buckets.get(key);
    if (!existing) {
      const fresh = { tokens: burst, updatedAtMs: nowMs };
      buckets.set(key, fresh);
      return fresh;
    }
    const elapsed = Math.max(0, nowMs - existing.updatedAtMs);
    existing.tokens = Math.min(burst, existing.tokens + elapsed * refillPerMs);
    existing.updatedAtMs = nowMs;
    return existing;
  }

  return {
    allow(key, nowMs) {
      const bucket = refill(key, nowMs);
      if (bucket.tokens < 1) return false;
      bucket.tokens -= 1;
      return true;
    },
    retryAfterSeconds(key, nowMs) {
      const bucket = refill(key, nowMs);
      if (bucket.tokens >= 1) return 0;
      return Math.ceil((1 - bucket.tokens) / refillPerMs);
    },
  };
}

/** Shared limiter for the public status route. */
export const statusRateLimiter: RateLimiter = createRateLimiter();
