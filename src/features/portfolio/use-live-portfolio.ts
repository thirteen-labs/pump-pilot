import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '../auth/auth-provider';
import { isDefinitiveSessionEnd } from '../auth/client';
import { ApiError } from '../../services/data-api';
import type {
  LiveHistoryPage,
  LivePositionsPage,
  LiveSyncResult,
} from './contracts';
import {
  deleteLivePortfolio,
  fetchLiveHistory,
  fetchLivePositions,
  flattenLiveHistory,
  flattenLivePositions,
  invalidateLiveQueries,
  LIVE_HISTORY_QUERY_KEY,
  LIVE_POSITIONS_QUERY_KEY,
  requestLiveSync,
  setLiveWallet,
} from './server-client';

export { invalidateLiveQueries, LIVE_HISTORY_QUERY_KEY, LIVE_POSITIONS_QUERY_KEY };

/**
 * Read-only Live wallet tracking for signed-in users (spec 0006).
 * Mirrors `useServerPaperAccount`: screens never touch tokens, the
 * session expires on a definitive server rejection, and mutations
 * invalidate the Live queries. Positions and history are cursor-paged;
 * while a sync is queued/running the positions query polls so the UI
 * settles into `ready`/`incomplete` without a manual refresh.
 */
export function useLivePortfolio(options: { pageSize?: number } = {}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const signedIn = auth.status === 'signed-in';
  const pageSize = options.pageSize ?? 25;

  const withToken = useCallback(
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

  const positionsQuery = useInfiniteQuery<
    LivePositionsPage,
    ApiError,
    InfiniteData<LivePositionsPage, string | undefined>,
    [string, string | null],
    string | undefined
  >({
    queryKey: [LIVE_POSITIONS_QUERY_KEY, auth.sessionId],
    enabled: signedIn,
    retry: false,
    initialPageParam: undefined,
    refetchInterval: (query) => {
      const state = query.state.data?.pages.at(-1)?.syncState;
      return state === 'queued' || state === 'running' ? 3_000 : false;
    },
    queryFn: ({ pageParam }) =>
      withToken((token) => fetchLivePositions(token, { limit: pageSize, cursor: pageParam })),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const historyQuery = useInfiniteQuery<
    LiveHistoryPage,
    ApiError,
    InfiniteData<LiveHistoryPage, string | undefined>,
    [string, string | null],
    string | undefined
  >({
    queryKey: [LIVE_HISTORY_QUERY_KEY, auth.sessionId],
    enabled: signedIn,
    retry: false,
    initialPageParam: undefined,
    queryFn: ({ pageParam }) =>
      withToken((token) => fetchLiveHistory(token, { limit: pageSize, cursor: pageParam })),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const setWallet = useCallback(
    async (walletAddress: string): Promise<LiveSyncResult> => {
      const result = await withToken((token) => setLiveWallet(token, walletAddress));
      invalidateLiveQueries(queryClient);
      return result;
    },
    [queryClient, withToken],
  );

  const requestSync = useCallback(async (): Promise<LiveSyncResult> => {
    const result = await withToken((token) => requestLiveSync(token));
    invalidateLiveQueries(queryClient);
    return result;
  }, [queryClient, withToken]);

  const removeLivePortfolio = useCallback(async (): Promise<void> => {
    await withToken((token) => deleteLivePortfolio(token));
    invalidateLiveQueries(queryClient);
  }, [queryClient, withToken]);

  const positionsPages = positionsQuery.data?.pages;
  const historyPages = historyQuery.data?.pages;
  const firstPositionsPage = positionsPages?.[0] ?? null;

  return {
    signedIn,
    walletAddress: firstPositionsPage?.walletAddress ?? null,
    syncState: firstPositionsPage?.syncState ?? null,
    lastSyncedAt: firstPositionsPage?.lastSyncedAt ?? null,
    positions: positionsPages ? flattenLivePositions(positionsPages) : null,
    positionsLoading: signedIn && positionsQuery.isLoading,
    positionsError: positionsQuery.error ?? null,
    hasMorePositions: positionsQuery.hasNextPage ?? false,
    isLoadingMorePositions: positionsQuery.isFetchingNextPage,
    loadMorePositions: () => positionsQuery.fetchNextPage(),
    activity: historyPages ? flattenLiveHistory(historyPages) : null,
    historyLoading: signedIn && historyQuery.isLoading,
    historyError: historyQuery.error ?? null,
    hasMoreHistory: historyQuery.hasNextPage ?? false,
    isLoadingMoreHistory: historyQuery.isFetchingNextPage,
    loadMoreHistory: () => historyQuery.fetchNextPage(),
    setWallet,
    requestSync,
    removeLivePortfolio,
    refresh: () => {
      void positionsQuery.refetch();
      void historyQuery.refetch();
    },
  };
}

export type UseLivePortfolio = ReturnType<typeof useLivePortfolio>;
