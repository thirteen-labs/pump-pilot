import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchMarketTokens } from '@/features/market/api';
import type { MarketToken, MarketTokenPage } from '@/features/market/contracts';
import { useFeedFilterStore } from '@/features/market/feed-filter-store';
import {
  dedupeTokens,
  filterTokens,
  isCurrentGeneration,
  mergeRefreshedData,
  SEARCH_DEBOUNCE_MS,
} from '@/features/market/feed-utils';
import { ApiError, isOfflineError } from '@/services/data-api';
import { CACHE_MAX_AGE_MS, FEED_QUERY_KEY } from '@/services/query-client';

export const PAGE_SIZE = 25;
export const MAX_PAGES = 8;

export function useMarketTokens() {
  const queryClient = useQueryClient();
  const searchTerm = useFeedFilterStore((state) => state.searchTerm);
  const timeFilter = useFeedFilterStore((state) => state.timeFilter);
  const sort = useFeedFilterStore((state) => state.sort);
  const setSearchTerm = useFeedFilterStore((state) => state.setSearchTerm);
  const setTimeFilter = useFeedFilterStore((state) => state.setTimeFilter);
  const setSort = useFeedFilterStore((state) => state.setSort);
  const storeBumpGeneration = useFeedFilterStore((state) => state.bumpGeneration);

  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);
  const [feedClock, setFeedClock] = useState(() => ({ now: Date.now(), generation: 0 }));
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<ApiError | null>(null);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const refreshingRef = useRef(false);

  const bumpGeneration = useCallback(() => {
    storeBumpGeneration();
    setFeedClock({ now: Date.now(), generation: useFeedFilterStore.getState().feedGeneration });
  }, [storeBumpGeneration]);

  const query = useInfiniteQuery<
    MarketTokenPage,
    ApiError,
    InfiniteData<MarketTokenPage>,
    typeof FEED_QUERY_KEY,
    string | undefined
  >({
    queryKey: FEED_QUERY_KEY,
    queryFn: ({ pageParam, signal }) =>
      fetchMarketTokens({ limit: PAGE_SIZE, cursor: pageParam, signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    maxPages: MAX_PAGES,
    retry: false,
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Keep the stale label honest while the app sits idle on a cached feed.
  useEffect(() => {
    const timer = setInterval(() => {
      setFeedClock((clock) => ({ ...clock, now: Date.now() }));
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const items = useMemo(
    () => dedupeTokens(query.data?.pages.flatMap((page) => page.tokens) ?? []),
    [query.data],
  );

  const filteredItems = useMemo(
    () => filterTokens(items, { searchTerm: debouncedSearch, timeFilter, sort, now: feedClock.now }),
    [items, debouncedSearch, timeFilter, sort, feedClock],
  );

  const error: ApiError | null = refreshError ?? query.error ?? null;
  const stale =
    error !== null ||
    (query.dataUpdatedAt > 0 && feedClock.now - query.dataUpdatedAt > CACHE_MAX_AGE_MS);

  const recoverInvalidCursor = useCallback(async () => {
    const generation = useFeedFilterStore.getState().feedGeneration;
    try {
      const fresh = await fetchMarketTokens({ limit: PAGE_SIZE });
      if (!isCurrentGeneration(useFeedFilterStore.getState().feedGeneration, generation)) return;
      queryClient.setQueryData<InfiniteData<MarketTokenPage>>(FEED_QUERY_KEY, (old) =>
        mergeRefreshedData(old, fresh, MAX_PAGES, true),
      );
      bumpGeneration();
      setLoadMoreFailed(false);
    } catch {
      setLoadMoreFailed(true);
    }
  }, [bumpGeneration, queryClient]);

  // TanStack Query v5 refetches every page on refetch, so page zero is updated
  // through the cache directly. The persistence client saves it for us.
  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    const generation = useFeedFilterStore.getState().feedGeneration;
    refreshingRef.current = true;
    setRefreshing(true);
    setRefreshError(null);
    setLoadMoreFailed(false);
    try {
      const fresh = await fetchMarketTokens({ limit: PAGE_SIZE });
      if (!isCurrentGeneration(useFeedFilterStore.getState().feedGeneration, generation)) return;
      queryClient.setQueryData<InfiniteData<MarketTokenPage>>(FEED_QUERY_KEY, (old) =>
        mergeRefreshedData(old, fresh, MAX_PAGES),
      );
      bumpGeneration();
    } catch (requestError) {
      const failure =
        requestError instanceof ApiError
          ? requestError
          : new ApiError('Could not refresh the token feed.', 0, 'UNKNOWN');
      if (isCurrentGeneration(useFeedFilterStore.getState().feedGeneration, generation)) {
        setRefreshError(failure);
      }
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [bumpGeneration, queryClient]);

  const loadMore = useCallback(async () => {
    if (query.isFetching || refreshingRef.current || !query.hasNextPage) return;
    const generation = useFeedFilterStore.getState().feedGeneration;
    setLoadMoreFailed(false);
    try {
      await query.fetchNextPage({ throwOnError: true });
      if (!isCurrentGeneration(useFeedFilterStore.getState().feedGeneration, generation)) return;
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'INVALID_CURSOR') {
        await recoverInvalidCursor();
        return;
      }
      setLoadMoreFailed(true);
    }
  }, [query, recoverInvalidCursor]);

  return {
    items,
    filteredItems,
    searchTerm,
    setSearchTerm,
    timeFilter,
    setTimeFilter,
    sort,
    setSort,
    hasMore: query.hasNextPage ?? false,
    loading: query.isLoading,
    refreshing: refreshing || query.isFetching && !query.isLoading && !query.isFetchingNextPage,
    loadingMore: query.isFetchingNextPage,
    error: error instanceof Error ? error.message : null,
    errorKind: loadMoreFailed ? 'loadMore' : error !== null ? 'refresh' : null,
    offline: isOfflineError(error),
    stale,
    syncing: query.isFetching && !query.isLoading && !query.isFetchingNextPage,
    lastUpdatedAt: query.dataUpdatedAt > 0 ? query.dataUpdatedAt : null,
    now: feedClock.now,
    refresh,
    loadMore,
  };
}

export type { MarketToken };
