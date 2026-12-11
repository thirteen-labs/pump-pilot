import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '../auth/auth-provider';
import { isDefinitiveSessionEnd } from '../auth/client';
import { ApiError } from '../../services/data-api';
import type {
  PaperAccount,
  PaperCashCreate,
  PaperCashPage,
  PaperCashResult,
  PaperOrderCreate,
  PaperOrderPage,
  PaperOrderResult,
} from './contracts';
import {
  createServerPaperOrder,
  fetchServerPaperAccount,
  fetchServerPaperCash,
  fetchServerPaperOrders,
  flattenCashPages,
  flattenOrderPages,
  moveServerPaperCash,
} from './server-client';

export { flattenCashPages, flattenOrderPages } from './server-client';

export const PAPER_ACCOUNT_QUERY_KEY = 'paper-account';
export const PAPER_ORDERS_QUERY_KEY = 'paper-orders';
export const PAPER_CASH_QUERY_KEY = 'paper-cash';

/**
 * Server paper account for signed-in users (spec 0018 client wiring).
 * Screens never touch tokens: this hook reads them through the auth
 * provider (`getAccessToken`, refresh-aware) exactly like the sessions
 * screen, expires the local session on a definitive server rejection,
 * and invalidates the account/orders/cash queries after any confirmed
 * mutation so balances refresh from the ledger-derived read. The
 * invalidation is fire-and-forget: a confirmed fill is returned to the
 * caller immediately instead of waiting on two refetches.
 *
 * Orders and cash history are cursor-paged infinite queries: `orders`
 * and `cashMovements` accumulate every loaded page, `nextCursor` values
 * say whether more history exists, and `loadMoreOrders`/`loadMoreCash`
 * fetch the next page.
 *
 * Signed-out use stays on the on-device path (`usePaperAccount`); this
 * hook simply stays disabled and reports `signedIn: false`.
 */
export function useServerPaperAccount(
  options: { fetchOrders?: boolean; fetchCash?: boolean; pageSize?: number } = {},
) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const signedIn = auth.status === 'signed-in';
  const withOrders = options.fetchOrders ?? false;
  const withCash = options.fetchCash ?? false;
  const pageSize = options.pageSize ?? 25;

  const withToken = useCallback(
    async <T,>(action: (token: string) => Promise<T>): Promise<T> => {
      const token = await auth.getAccessToken();
      if (!token) {
        // Soft failure (offline refresh): the provider keeps the stored
        // session, so this surfaces as a load/command error, not expiry.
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

  const accountQuery = useQuery<PaperAccount, ApiError>({
    queryKey: [PAPER_ACCOUNT_QUERY_KEY, auth.sessionId],
    enabled: signedIn,
    retry: false,
    queryFn: () => withToken((token) => fetchServerPaperAccount(token)),
  });

  const ordersQuery = useInfiniteQuery<PaperOrderPage, ApiError, InfiniteData<PaperOrderPage, string | undefined>, [string, string | null], string | undefined>({
    queryKey: [PAPER_ORDERS_QUERY_KEY, auth.sessionId],
    enabled: signedIn && withOrders,
    retry: false,
    initialPageParam: undefined,
    queryFn: ({ pageParam }) =>
      withToken((token) => fetchServerPaperOrders(token, { limit: pageSize, cursor: pageParam })),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const cashQuery = useInfiniteQuery<PaperCashPage, ApiError, InfiniteData<PaperCashPage, string | undefined>, [string, string | null], string | undefined>({
    queryKey: [PAPER_CASH_QUERY_KEY, auth.sessionId],
    enabled: signedIn && withCash,
    retry: false,
    initialPageParam: undefined,
    queryFn: ({ pageParam }) =>
      withToken((token) => fetchServerPaperCash(token, { limit: pageSize, cursor: pageParam })),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const invalidatePaperQueries = useCallback(() => {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: [PAPER_ACCOUNT_QUERY_KEY] }),
      queryClient.invalidateQueries({ queryKey: [PAPER_ORDERS_QUERY_KEY] }),
      queryClient.invalidateQueries({ queryKey: [PAPER_CASH_QUERY_KEY] }),
    ]);
  }, [queryClient]);

  /** Places one idempotent server paper order. Throws ApiError on failure. */
  const placeOrder = useCallback(
    async (input: PaperOrderCreate): Promise<PaperOrderResult> => {
      const result = await withToken((token) => createServerPaperOrder(token, input));
      invalidatePaperQueries();
      return result;
    },
    [invalidatePaperQueries, withToken],
  );

  /** Moves server paper cash by exact lamports. Throws ApiError on failure. */
  const moveCash = useCallback(
    async (input: PaperCashCreate): Promise<PaperCashResult> => {
      const result = await withToken((token) => moveServerPaperCash(token, input));
      invalidatePaperQueries();
      return result;
    },
    [invalidatePaperQueries, withToken],
  );

  /**
   * Fresh one-page order read bypassing the cache. Used to resolve an
   * ambiguous mutation outcome: the caller checks whether its
   * idempotency key is present in the returned page.
   */
  const loadOrdersPage = useCallback(
    (cursor?: string): Promise<PaperOrderPage> =>
      withToken((token) => fetchServerPaperOrders(token, { limit: pageSize, cursor })),
    [pageSize, withToken],
  );

  const ordersPages = ordersQuery.data?.pages;
  const cashPages = cashQuery.data?.pages;
  const ordersNextCursor = ordersPages?.at(-1)?.nextCursor ?? null;
  const cashNextCursor = cashPages?.at(-1)?.nextCursor ?? null;

  return {
    signedIn,
    account: accountQuery.data ?? null,
    accountLoading: signedIn && accountQuery.isLoading,
    accountError: accountQuery.error ?? null,
    orders: ordersPages ? flattenOrderPages(ordersPages) : null,
    ordersLoading: signedIn && withOrders && ordersQuery.isLoading,
    ordersError: ordersQuery.error ?? null,
    ordersNextCursor,
    hasMoreOrders: ordersQuery.hasNextPage ?? false,
    isLoadingMoreOrders: ordersQuery.isFetchingNextPage,
    loadMoreOrders: () => ordersQuery.fetchNextPage(),
    cashMovements: cashPages ? flattenCashPages(cashPages) : null,
    cashLoading: signedIn && withCash && cashQuery.isLoading,
    cashError: cashQuery.error ?? null,
    cashNextCursor,
    hasMoreCash: cashQuery.hasNextPage ?? false,
    isLoadingMoreCash: cashQuery.isFetchingNextPage,
    loadMoreCash: () => cashQuery.fetchNextPage(),
    placeOrder,
    moveCash,
    loadOrdersPage,
    refreshAccount: () => queryClient.invalidateQueries({ queryKey: [PAPER_ACCOUNT_QUERY_KEY] }),
    refreshOrders: () => queryClient.invalidateQueries({ queryKey: [PAPER_ORDERS_QUERY_KEY] }),
    refreshCash: () => queryClient.invalidateQueries({ queryKey: [PAPER_CASH_QUERY_KEY] }),
  };
}

export type UseServerPaperAccount = ReturnType<typeof useServerPaperAccount>;
