import { ApiError, isOfflineError, requestJson, requestJsonCommand, requestNoContent } from '../../services/data-api';
import { formatRetryAfter, NETWORK_COPY } from '../auth/client';

import {
  TrackedWalletEntrySchema,
  TrackedWalletListPageSchema,
  TrackedWalletTradesPageSchema,
  TrackedSyncResultSchema,
  type TrackedWalletAdd,
  type TrackedWalletEntry,
  type TrackedWalletListPage,
  type TrackedWalletTrade,
  type TrackedWalletTradesPage,
  type TrackedSyncResult,
} from './contracts';

/**
 * Client for the watched wallet routes (spec 0020). Pure module:
 * screens never see tokens — the hook supplies the access token.
 * Mutations are single attempt commands; adding a duplicate address
 * returns the existing entry server side, so a retry is safe.
 */

export const TRACKED_WALLETS_QUERY_KEY = 'tracked-wallets';
export const TRACKED_WALLET_QUERY_KEY = 'tracked-wallet';
export const TRACKED_TRADES_QUERY_KEY = 'tracked-wallet-trades';

export function invalidateTrackedQueries(queryClient: {
  invalidateQueries: (filters: { queryKey: [string] }) => unknown;
}): void {
  void queryClient.invalidateQueries({ queryKey: [TRACKED_WALLETS_QUERY_KEY] });
  void queryClient.invalidateQueries({ queryKey: [TRACKED_WALLET_QUERY_KEY] });
  void queryClient.invalidateQueries({ queryKey: [TRACKED_TRADES_QUERY_KEY] });
}

function bearerHeaders(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

export async function fetchTrackedWallets(
  accessToken: string,
  options: { limit?: number; cursor?: string } = {},
): Promise<TrackedWalletListPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 25));
  if (options.cursor) params.set('cursor', options.cursor);
  return requestJson(
    `/api/tracked-wallets?${params.toString()}`,
    TrackedWalletListPageSchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

export async function fetchTrackedWallet(
  accessToken: string,
  id: string,
): Promise<TrackedWalletEntry> {
  return requestJson(
    `/api/tracked-wallets/${encodeURIComponent(id)}`,
    TrackedWalletEntrySchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

export async function fetchTrackedWalletTrades(
  accessToken: string,
  id: string,
  options: { limit?: number; cursor?: string; assetMint?: string } = {},
): Promise<TrackedWalletTradesPage> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 25));
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.assetMint) params.set('assetMint', options.assetMint);
  return requestJson(
    `/api/tracked-wallets/${encodeURIComponent(id)}/trades?${params.toString()}`,
    TrackedWalletTradesPageSchema,
    undefined,
    bearerHeaders(accessToken),
  );
}

export async function addTrackedWallet(
  accessToken: string,
  input: TrackedWalletAdd,
): Promise<TrackedWalletEntry> {
  return requestJsonCommand('/api/tracked-wallets', TrackedWalletEntrySchema, {
    method: 'POST',
    body: input,
    headers: bearerHeaders(accessToken),
  });
}

export async function requestTrackedSync(
  accessToken: string,
  id: string,
): Promise<TrackedSyncResult> {
  return requestJsonCommand(`/api/tracked-wallets/${encodeURIComponent(id)}/sync`, TrackedSyncResultSchema, {
    method: 'POST',
    headers: bearerHeaders(accessToken),
  });
}

export async function deleteTrackedWallet(accessToken: string, id: string): Promise<void> {
  return requestNoContent(`/api/tracked-wallets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: bearerHeaders(accessToken),
  });
}

/** Flatten accumulated list pages, deduped by entry id. */
export function flattenTrackedWallets(pages: TrackedWalletListPage[]): TrackedWalletEntry[] {
  const seen = new Set<string>();
  const entries: TrackedWalletEntry[] = [];
  for (const page of pages) {
    for (const entry of page.entries) {
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        entries.push(entry);
      }
    }
  }
  return entries;
}

/** Flatten accumulated trade pages, deduped by trade id. */
export function flattenTrackedTrades(pages: TrackedWalletTradesPage[]): TrackedWalletTrade[] {
  const seen = new Set<string>();
  const trades: TrackedWalletTrade[] = [];
  for (const page of pages) {
    for (const trade of page.trades) {
      if (!seen.has(trade.id)) {
        seen.add(trade.id);
        trades.push(trade);
      }
    }
  }
  return trades;
}

const TRACKED_UNAVAILABLE_COPY = 'Tracked wallets are temporarily unavailable. Please try again.';
const SESSION_EXPIRED_COPY = 'Your session is no longer valid. Sign in again.';

/** Maps tracked wallet route failures to display copy. */
export function trackedApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SESSION_INVALID' || error.status === 401) {
      return SESSION_EXPIRED_COPY;
    }
    if (error.code === 'RATE_LIMITED' || error.code === 'SYNC_RATE_LIMITED') {
      return `Too many tracked wallet requests. Try again in ${formatRetryAfter(error.retryAfterSeconds ?? 60)}.`;
    }
    if (isOfflineError(error)) return NETWORK_COPY;
    if (error.code === 'TRACKED_WALLET_UNAVAILABLE') return TRACKED_UNAVAILABLE_COPY;
    if (error.status >= 400 && error.status < 500) return error.message;
    return TRACKED_UNAVAILABLE_COPY;
  }
  return TRACKED_UNAVAILABLE_COPY;
}
