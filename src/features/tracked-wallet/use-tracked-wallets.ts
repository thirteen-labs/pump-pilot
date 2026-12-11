import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { useAuth } from '../auth/auth-provider';
import { isDefinitiveSessionEnd } from '../auth/client';
import { ApiError } from '../../services/data-api';
import type {
  TrackedWalletAdd,
  TrackedWalletEntry,
  TrackedWalletListPage,
  TrackedWalletTradesPage,
  TrackedSyncResult,
} from './contracts';
import {
  addTrackedWallet,
  deleteTrackedWallet,
  fetchTrackedWallet,
  fetchTrackedWallets,
  fetchTrackedWalletTrades,
  flattenTrackedTrades,
  flattenTrackedWallets,
  invalidateTrackedQueries,
  requestTrackedSync,
  TRACKED_TRADES_QUERY_KEY,
  TRACKED_WALLETS_QUERY_KEY,
  TRACKED_WALLET_QUERY_KEY,
} from './server-client';

export {
  invalidateTrackedQueries,
  TRACKED_TRADES_QUERY_KEY,
  TRACKED_WALLETS_QUERY_KEY,
  TRACKED_WALLET_QUERY_KEY,
};

type WithToken = <T>(action: (token: string) => Promise<T>) => Promise<T>;

function useWithToken(): WithToken {
  const auth = useAuth();
  return useCallback(
    async <T,>(action: (token: string) => Promise<T>): Promise<T> => {
      const token = await auth.getAccessToken();
      if (!token) {
        throw new ApiError('The server could not be reached.', 0, 'NETWORK_ERROR');
      }
      try {
        return await action(token);
      } catch (error) {
        if (isDefinitiveSessionEnd(error)) {
          auth.expireSession();
        }
        throw error;
      }
    },
    [auth],
  );
}

function isSyncing(state: string | undefined): boolean {
  return state === 'queued' || state === 'running';
}

/**
 * Watched wallet list for signed-in users (spec 0020). Screens never
 * touch tokens, mutations invalidate the tracked queries, and the
 * list polls every 3 seconds while any entry is syncing.
 */
export function useTrackedWallets(options: { pageSize?: number } = {}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const withToken = useWithToken();
  const signedIn = auth.status === 'signed-in';
  const pageSize = options.pageSize ?? 25;

  const listQuery = useInfiniteQuery<
    TrackedWalletListPage,
    ApiError,
    InfiniteData<TrackedWalletListPage, string | undefined>,
    [string, string | null],
    string | undefined
  >({
    queryKey: [TRACKED_WALLETS_QUERY_KEY, auth.sessionId],
    enabled: signedIn,
    retry: false,
    initialPageParam: undefined,
    refetchInterval: (query) => {
      const entries = query.state.data?.pages.at(-1)?.entries ?? [];
      return entries.some((entry) => isSyncing(entry.syncState)) ? 3_000 : false;
    },
    queryFn: ({ pageParam }) =>
      withToken((token) => fetchTrackedWallets(token, { limit: pageSize, cursor: pageParam })),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const addWallet = useCallback(
    async (input: TrackedWalletAdd): Promise<TrackedWalletEntry> => {
      const entry = await withToken((token) => addTrackedWallet(token, input));
      invalidateTrackedQueries(queryClient);
      return entry;
    },
    [queryClient, withToken],
  );

  const pages = listQuery.data?.pages;

  return {
    signedIn,
    entries: pages ? flattenTrackedWallets(pages) : null,
    isLoading: signedIn && listQuery.isLoading,
    error: listQuery.error ?? null,
    hasMore: listQuery.hasNextPage ?? false,
    isLoadingMore: listQuery.isFetchingNextPage,
    loadMore: () => listQuery.fetchNextPage(),
    refresh: () => {
      void listQuery.refetch();
    },
    addWallet,
  };
}

export type UseTrackedWallets = ReturnType<typeof useTrackedWallets>;

/** One watched wallet detail plus its paged saved trades (spec 0020). */
export function useTrackedWalletDetail(id: string | null, options: { pageSize?: number } = {}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const withToken = useWithToken();
  const signedIn = auth.status === 'signed-in';
  const pageSize = options.pageSize ?? 25;
  const enabled = signedIn && id !== null;

  const entryQuery = useQuery<TrackedWalletEntry, ApiError>({
    queryKey: [TRACKED_WALLET_QUERY_KEY, auth.sessionId, id],
    enabled,
    retry: false,
    refetchInterval: (query) => (isSyncing(query.state.data?.syncState) ? 3_000 : false),
    queryFn: () => withToken((token) => fetchTrackedWallet(token, id!)),
  });

  const entrySyncing = isSyncing(entryQuery.data?.syncState);

  const tradesQuery = useInfiniteQuery<
    TrackedWalletTradesPage,
    ApiError,
    InfiniteData<TrackedWalletTradesPage, string | undefined>,
    [string, string | null, string | null],
    string | undefined
  >({
    queryKey: [TRACKED_TRADES_QUERY_KEY, auth.sessionId, id],
    enabled,
    retry: false,
    initialPageParam: undefined,
    // Trades do not poll: entry polling (3s) plus a trades poll would
    // exceed the shared 30/minute limiter. Trades refetch when the
    // sync settles (effect below); basis rows are only authoritative
    // after completion anyway.
    queryFn: ({ pageParam }) =>
      withToken((token) => fetchTrackedWalletTrades(token, id!, { limit: pageSize, cursor: pageParam })),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const wasSyncingRef = useRef(false);
  const refetchTrades = tradesQuery.refetch;
  useEffect(() => {
    if (wasSyncingRef.current && !entrySyncing && entryQuery.data) {
      void refetchTrades();
    }
    wasSyncingRef.current = entrySyncing;
  }, [entryQuery.data, entrySyncing, refetchTrades]);

  const requestSync = useCallback(async (): Promise<TrackedSyncResult> => {
    if (!id) throw new ApiError('Tracked wallet not found.', 404, 'TRACKED_WALLET_NOT_FOUND');
    const result = await withToken((token) => requestTrackedSync(token, id));
    invalidateTrackedQueries(queryClient);
    return result;
  }, [id, queryClient, withToken]);

  const removeWallet = useCallback(async (): Promise<void> => {
    if (!id) return;
    await withToken((token) => deleteTrackedWallet(token, id));
    invalidateTrackedQueries(queryClient);
  }, [id, queryClient, withToken]);

  const tradePages = tradesQuery.data?.pages;

  return {
    signedIn,
    entry: entryQuery.data ?? null,
    entryLoading: enabled && entryQuery.isLoading,
    entryError: entryQuery.error ?? null,
    trades: tradePages ? flattenTrackedTrades(tradePages) : null,
    tradesLoading: enabled && tradesQuery.isLoading,
    tradesError: tradesQuery.error ?? null,
    hasMoreTrades: tradesQuery.hasNextPage ?? false,
    isLoadingMoreTrades: tradesQuery.isFetchingNextPage,
    loadMoreTrades: () => tradesQuery.fetchNextPage(),
    requestSync,
    removeWallet,
    refresh: () => {
      void entryQuery.refetch();
      void tradesQuery.refetch();
    },
  };
}

export type UseTrackedWalletDetail = ReturnType<typeof useTrackedWalletDetail>;
