import { authError, callerKey } from '../auth/http';
import { readServerConfig } from '../config';
import { getDatabase } from '../database/client';
import { SolanaRpcClient, SolanaRpcError } from '../market/solana-rpc';
import { readTokenSpotPrice } from '../market/spot-price';
import { createRateLimiter } from '../status/rate-limit';
import { createPaperService, PaperServiceError, type PaperService } from './service';

/**
 * Shared plumbing for paper routes (spec 0018): one service factory,
 * one per-caller limiter (burst 10, refill 30/minute, matching the
 * price route this mirrors), and the house error envelope.
 */

const paperRateLimiter = createRateLimiter();

/** Returns a 429 response when the caller is over budget, else null. */
export function paperRateLimitResponse(request: Request): Response | null {
  const key = callerKey(request);
  const nowMs = Date.now();
  if (paperRateLimiter.allow(key, nowMs)) return null;
  return authError(429, 'RATE_LIMITED', 'Too many paper requests. Please wait and try again.', {
    'Retry-After': String(paperRateLimiter.retryAfterSeconds(key, nowMs)),
  });
}

/** Builds the paper service bound to the configured database and RPC. */
export function createRequestPaperService(): PaperService {
  const { db } = getDatabase();
  const rpc = new SolanaRpcClient(readServerConfig().SOLANA_RPC_HTTP_URL);
  return createPaperService({
    db,
    readSpotPrice: (token) => readTokenSpotPrice(token, rpc),
  });
}

/**
 * Maps service/RPC failures onto the standard error envelope. Client
 * errors (4xx domain rejections) pass through with their code; RPC
 * outages become a 503 pricing error; anything else is a generic 503.
 * Only 5xx outcomes are logged as server failures.
 */
export function paperErrorResponse(error: unknown, event: string): Response {
  if (error instanceof PaperServiceError) {
    if (error.status >= 500) {
      console.error(JSON.stringify({
        level: 'error',
        event,
        code: error.code,
        errorName: error.name,
      }));
    }
    return authError(error.status, error.code, error.message);
  }
  if (error instanceof SolanaRpcError) {
    console.error(JSON.stringify({
      level: 'error',
      event,
      errorName: error.name,
      rpcFailure: true,
    }));
    return authError(503, 'PAPER_PRICE_UNAVAILABLE', 'The token price is temporarily unavailable. Try again.');
  }
  console.error(JSON.stringify({
    level: 'error',
    event,
    errorName: error instanceof Error ? error.name : 'UnknownError',
  }));
  return authError(503, 'PAPER_UNAVAILABLE', 'Paper trading is temporarily unavailable.');
}
