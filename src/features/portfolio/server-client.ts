import { ApiError, isOfflineError, requestJson, requestJsonCommand, requestNoContent } from '../../services/data-api';
import { formatRetryAfter, NETWORK_COPY } from '../auth/client';

import {
  LiveHistoryPageSchema,
  LiveOrderRecordSchema,
  LiveOrderResultSchema,
  LiveOrdersPageSchema,
  LivePositionsPageSchema,
  LiveSyncResultSchema,
  PaperAccountSchema,
  PaperCashPageSchema,
  PaperCashResultSchema,
  PaperOrderPageSchema,
  PaperOrderResultSchema,
  paperIdempotencyKeySchema,
  type LiveHistoryPage,
  type LiveOrderCreate,
  type LiveOrderRecord,
  type LiveOrderResult,
  type LiveOrdersPage,
  type LivePumpOrderCreate,
  type LivePositionsPage,
  type LiveSignatureReport,
  type LiveSyncResult,
  type PaperAccount,
  type PaperCashCreate,
  type PaperCashMovement,
  type PaperCashPage,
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

export const LIVE_POSITIONS_QUERY_KEY = 'live-positions';
export const LIVE_HISTORY_QUERY_KEY = 'live-history';

/** Refreshes both Live reads after a wallet or sync mutation succeeds. */
export function invalidateLiveQueries(queryClient: {
  invalidateQueries: (filters: { queryKey: [string] }) => unknown;
}): void {
  void queryClient.invalidateQueries({ queryKey: [LIVE_POSITIONS_QUERY_KEY] });
  void queryClient.invalidateQueries({ queryKey: [LIVE_HISTORY_QUERY_KEY] });
}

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

export async function fetchServerPaperCash(
  accessToken: string,
  options: { limit?: number; cursor?: string } = {},
): Promise<PaperCashPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 25));
  if (options.cursor) params.set('cursor', options.cursor);
  return requestJson(
    `/api/paper/cash?${params.toString()}`,
    PaperCashPageSchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

/** Flatten accumulated order pages, dropping any id repeated across a page boundary. */
export function flattenOrderPages(pages: PaperOrderPage[]): PaperOrderResult[] {
  const seen = new Set<string>();
  const orders: PaperOrderResult[] = [];
  for (const page of pages) {
    for (const order of page.orders) {
      if (!seen.has(order.id)) {
        seen.add(order.id);
        orders.push(order);
      }
    }
  }
  return orders;
}

/** Flatten accumulated cash pages, deduped by idempotency key. */
export function flattenCashPages(pages: PaperCashPage[]): PaperCashMovement[] {
  const seen = new Set<string>();
  const movements: PaperCashMovement[] = [];
  for (const page of pages) {
    for (const movement of page.movements) {
      if (!seen.has(movement.idempotencyKey)) {
        seen.add(movement.idempotencyKey);
        movements.push(movement);
      }
    }
  }
  return movements;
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
 * Live (read-only wallet tracking, spec 0006) client. Mutations are
 * single-attempt commands; setting the same address or requesting a
 * sync while one is active is idempotent server-side, so a retry is
 * safe without an idempotency key.
 */
export async function fetchLivePositions(
  accessToken: string,
  options: { limit?: number; cursor?: string } = {},
): Promise<LivePositionsPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 25));
  if (options.cursor) params.set('cursor', options.cursor);
  return requestJson(
    `/api/portfolios/live?${params.toString()}`,
    LivePositionsPageSchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

export async function fetchLiveHistory(
  accessToken: string,
  options: { limit?: number; cursor?: string; assetMint?: string } = {},
): Promise<LiveHistoryPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 25));
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.assetMint) params.set('assetMint', options.assetMint);
  return requestJson(
    `/api/portfolios/live/history?${params.toString()}`,
    LiveHistoryPageSchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

export async function setLiveWallet(
  accessToken: string,
  walletAddress: string,
): Promise<LiveSyncResult> {
  return requestJsonCommand('/api/portfolios/live/wallet', LiveSyncResultSchema, {
    method: 'PUT',
    body: { walletAddress },
    headers: bearerHeaders(accessToken),
  });
}

export async function requestLiveSync(accessToken: string): Promise<LiveSyncResult> {
  return requestJsonCommand('/api/portfolios/live/sync', LiveSyncResultSchema, {
    method: 'POST',
    headers: bearerHeaders(accessToken),
  });
}

export async function createLiveOrder(
  accessToken: string,
  input: LiveOrderCreate,
): Promise<LiveOrderResult> {
  return requestJsonCommand('/api/live/order', LiveOrderResultSchema, {
    method: 'POST',
    body: input,
    headers: bearerHeaders(accessToken),
  });
}

export async function createPumpLiveOrder(
  accessToken: string,
  input: LivePumpOrderCreate,
): Promise<LiveOrderResult> {
  return requestJsonCommand('/api/live/pump-order', LiveOrderResultSchema, {
    method: 'POST',
    body: input,
    headers: bearerHeaders(accessToken),
  });
}

/**
 * Reports the wallet signature after a live send so the server can
 * reconcile it to a terminal on-chain state (spec 0021). Idempotent
 * server side per signature.
 */
export async function reportLiveOrderSignature(
  accessToken: string,
  input: LiveSignatureReport,
): Promise<LiveOrderRecord> {
  return requestJsonCommand('/api/live/result', LiveOrderRecordSchema, {
    method: 'POST',
    body: {
      signature: input.signature,
      provider: input.provider,
      requestId: input.requestId ?? null,
    },
    headers: bearerHeaders(accessToken),
  });
}

export async function fetchLiveOrders(
  accessToken: string,
  limit = 25,
): Promise<LiveOrdersPage> {
  return requestJson(
    `/api/live/orders?limit=${limit}`,
    LiveOrdersPageSchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

const LIVE_UNAVAILABLE_COPY_LOCAL = 'Live trading is temporarily unavailable. Please try again.';

/** Maps Live order route failures to display copy. */
export function liveOrderApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SESSION_INVALID' || error.status === 401) {
      return SESSION_EXPIRED_COPY;
    }
    if (error.code === 'RATE_LIMITED') {
      return `Too many live requests. Try again in ${formatRetryAfter(error.retryAfterSeconds ?? 60)}.`;
    }
    if (isOfflineError(error)) return NETWORK_COPY;
    switch (error.code) {
      case 'LIVE_TRADING_DISABLED':
        return 'Live trading is disabled on this server.';
      case 'LIVE_EMERGENCY_STOP':
        return 'Live trading is paused by emergency stop.';
      case 'LIVE_ORDER_UNAVAILABLE':
      case 'LIVE_UNAVAILABLE':
        return LIVE_UNAVAILABLE_COPY_LOCAL;
      default:
        break;
    }
    if (error.status >= 400 && error.status < 500) return error.message;
    return LIVE_UNAVAILABLE_COPY_LOCAL;
  }
  return LIVE_UNAVAILABLE_COPY_LOCAL;
}

export async function deleteLivePortfolio(accessToken: string): Promise<void> {
  return requestNoContent('/api/portfolios/live', {
    method: 'DELETE',
    headers: bearerHeaders(accessToken),
  });
}

/** Flatten accumulated Live position pages, deduped by normalized mint. */
export function flattenLivePositions(pages: LivePositionsPage[]) {
  const seen = new Set<string>();
  const positions: LivePositionsPage['positions'] = [];
  for (const page of pages) {
    for (const position of page.positions) {
      if (!seen.has(position.normalizedMint)) {
        seen.add(position.normalizedMint);
        positions.push(position);
      }
    }
  }
  return positions;
}

/** Flatten accumulated Live history pages, deduped by entry id. */
export function flattenLiveHistory(pages: LiveHistoryPage[]) {
  const seen = new Set<string>();
  const activity: LiveHistoryPage['activity'] = [];
  for (const page of pages) {
    for (const item of page.activity) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        activity.push(item);
      }
    }
  }
  return activity;
}

const LIVE_UNAVAILABLE_COPY = 'Live wallet tracking is temporarily unavailable. Please try again.';

/** Maps Live route failures to display copy (mirrors paperApiErrorMessage). */
export function liveApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SESSION_INVALID' || error.status === 401) {
      return SESSION_EXPIRED_COPY;
    }
    if (error.code === 'RATE_LIMITED' || error.code === 'SYNC_RATE_LIMITED') {
      return `Too many Live requests. Try again in ${formatRetryAfter(error.retryAfterSeconds ?? 60)}.`;
    }
    if (isOfflineError(error)) return NETWORK_COPY;
    switch (error.code) {
      case 'LIVE_UNAVAILABLE':
      case 'LIVE_PRICE_UNAVAILABLE':
      case 'PORTFOLIO_UNAVAILABLE':
        return LIVE_UNAVAILABLE_COPY;
      default:
        break;
    }
    if (error.status >= 400 && error.status < 500) return error.message;
    return LIVE_UNAVAILABLE_COPY;
  }
  return LIVE_UNAVAILABLE_COPY;
}

/**
 * Client-generated idempotency key for one paper order or cash move.
 * The screen keeps the key pinned to its intent and reuses it on a
 * direct retry, so a retry after an ambiguous failure returns the
 * original server result instead of placing a second order. The key
 * alone does not protect an edited retry: minting a fresh key while
 * the first outcome is unknown can double-fill, so callers lock the
 * intent (see the outcome-unknown state in paper-preview) until the
 * server outcome is resolved.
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
 * Keeps one cash idempotency key per exact (direction, amount) intent
 * for the session. Retrying the same submit reuses its key (the server
 * answers duplicate), and revisiting an intent after other moves still
 * reuses the original key, so an ambiguous failure followed by edits
 * cannot double-move cash. Cleared per intent after a confirmed
 * success so the next identical move is a new intent. Entries are
 * never evicted: dropping an unresolved intent's key would mint a
 * fresh one on revisit and reopen the double-move this store exists
 * to prevent. The map is session-scoped and each entry is a tiny
 * string pair, so retaining unresolved intents is the safe bound.
 */
export class PaperCashKeyStore {
  private readonly keys = new Map<string, string>();

  keyFor(direction: 'deposit' | 'withdraw', amountLamports: string): string {
    const fingerprint = `${direction}:${amountLamports}`;
    const existing = this.keys.get(fingerprint);
    if (existing) return existing;
    const key = createPaperIdempotencyKey('cash');
    this.keys.set(fingerprint, key);
    return key;
  }

  clear(direction: 'deposit' | 'withdraw', amountLamports: string): void {
    this.keys.delete(`${direction}:${amountLamports}`);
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

/**
 * True when a paper mutation failure leaves the server outcome
 * unknown: the reply never arrived (network error, timeout, abort —
 * all status 0 in our ApiError shape) or arrived unusable
 * (INVALID_RESPONSE). The request may already have committed, so
 * callers must show an outcome-unknown state and keep the original
 * idempotency key pinned instead of minting a fresh one. A received
 * error response (4xx or a coded 5xx) is a definite outcome: the
 * server transaction did not commit.
 */
export function isAmbiguousPaperError(error: unknown): boolean {
  if (error instanceof Error && error.name === 'AbortError') return true;
  return (
    error instanceof ApiError &&
    (error.status === 0 || error.code === 'INVALID_RESPONSE')
  );
}
