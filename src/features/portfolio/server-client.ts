import { ApiError, isOfflineError, requestJson, requestJsonCommand } from '../../services/data-api';
import { formatRetryAfter, NETWORK_COPY } from '../auth/client';

import {
  PaperAccountSchema,
  PaperCashResultSchema,
  PaperOrderPageSchema,
  PaperOrderResultSchema,
  paperIdempotencyKeySchema,
  type PaperAccount,
  type PaperCashCreate,
  type PaperCashResult,
  type PaperOrderCreate,
  type PaperOrderPage,
  type PaperOrderResult,
} from './contracts';

/**
 * Client for the server paper-trading routes (spec 0018). Pure module:
 * no React Native imports, relative imports only, so Vitest can load it
 * like the auth client. Screens never see tokens — the hook in
 * `use-server-paper.ts` supplies the access token from auth state.
 *
 * Mutations use the single-attempt command helper: order and cash
 * writes are idempotent by client key, so the screen layer controls
 * retries explicitly instead of the transport retrying blindly.
 */

/** Display form for a mint in compact lists: `ABCD…wxyz`. */
export function shortMintLabel(mint: string): string {
  return mint.length > 10 ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : mint;
}

function bearerHeaders(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

export async function fetchServerPaperAccount(accessToken: string): Promise<PaperAccount> {
  return requestJson('/api/paper/account', PaperAccountSchema, undefined, bearerHeaders(accessToken));
}

export async function fetchServerPaperOrders(
  accessToken: string,
  options: { limit?: number; cursor?: string } = {},
): Promise<PaperOrderPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 25));
  if (options.cursor) params.set('cursor', options.cursor);
  return requestJson(
    `/api/paper/orders?${params.toString()}`,
    PaperOrderPageSchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

export async function createServerPaperOrder(
  accessToken: string,
  input: PaperOrderCreate,
): Promise<PaperOrderResult> {
  return requestJsonCommand('/api/paper/orders', PaperOrderResultSchema, {
    method: 'POST',
    body: input,
    headers: bearerHeaders(accessToken),
  });
}

export async function moveServerPaperCash(
  accessToken: string,
  input: PaperCashCreate,
): Promise<PaperCashResult> {
  return requestJsonCommand('/api/paper/cash', PaperCashResultSchema, {
    method: 'POST',
    body: input,
    headers: bearerHeaders(accessToken),
  });
}

/**
 * Client-generated idempotency key for one paper order or cash move.
 * The screen keeps the key with the quoted/confirmed intent and reuses
 * it on retry, so an ambiguous network failure can never double-fill:
 * the server returns the original result for an identical retry.
 */
export function createPaperIdempotencyKey(
  prefix: 'order' | 'cash',
  random: () => number = Math.random,
  now: () => number = Date.now,
): string {
  const stamp = now().toString(36);
  const entropy = Math.floor(random() * 0xffffffff).toString(36);
  const key = `${prefix}-${stamp}-${entropy}`;
  // Defensive: the generated shape always fits, but never hand the
  // server a key it would reject for format reasons.
  return paperIdempotencyKeySchema.parse(key);
}

/**
 * Keeps one cash idempotency key per exact (direction, amount) intent.
 * Retrying the same submit reuses the key (server answers duplicate);
 * changing the amount or direction mints a fresh key. Cleared after a
 * confirmed success so the next deposit is a new intent.
 */
export class PaperCashKeyStore {
  private current: { fingerprint: string; key: string } | null = null;

  keyFor(direction: 'deposit' | 'withdraw', amountLamports: string): string {
    const fingerprint = `${direction}:${amountLamports}`;
    if (this.current?.fingerprint !== fingerprint) {
      this.current = { fingerprint, key: createPaperIdempotencyKey('cash') };
    }
    return this.current.key;
  }

  clear(): void {
    this.current = null;
  }
}

const PAPER_PRICE_UNAVAILABLE_COPY = 'The token price is temporarily unavailable. Try again in a moment.';
const PAPER_UNAVAILABLE_COPY = 'Paper trading is temporarily unavailable. Please try again.';
const SESSION_EXPIRED_COPY = 'Your session is no longer valid. Sign in again.';

/**
 * Maps paper route failures to display copy. Domain rejections (422
 * capacity, 409 conflict, validation) carry explicit server messages
 * written for users, so they pass through like auth validation copy;
 * transport and server failures collapse to safe generic lines.
 */
export function paperApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SESSION_INVALID' || error.status === 401) {
      return SESSION_EXPIRED_COPY;
    }
    if (error.code === 'RATE_LIMITED') {
      return `Too many paper requests. Try again in ${formatRetryAfter(error.retryAfterSeconds ?? 60)}.`;
    }
    if (isOfflineError(error)) return NETWORK_COPY;
    switch (error.code) {
      case 'PAPER_PRICE_UNAVAILABLE':
        return PAPER_PRICE_UNAVAILABLE_COPY;
      case 'PAPER_UNAVAILABLE':
      case 'PORTFOLIO_UNAVAILABLE':
        return PAPER_UNAVAILABLE_COPY;
      default:
        break;
    }
    if (error.status >= 400 && error.status < 500) return error.message;
    return PAPER_UNAVAILABLE_COPY;
  }
  return PAPER_UNAVAILABLE_COPY;
}
