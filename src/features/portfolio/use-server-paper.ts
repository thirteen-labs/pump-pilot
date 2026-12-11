import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { isDefinitiveSessionEnd } from '@/features/auth/client';
import { ApiError } from '@/services/data-api';

import type { PaperAccount, PaperCashCreate, PaperOrderCreate, PaperOrderPage, PaperOrderResult, PaperCashResult } from './contracts';
import {
  createServerPaperOrder,
  fetchServerPaperAccount,
  fetchServerPaperOrders,
  moveServerPaperCash,
} from './server-client';

export const PAPER_ACCOUNT_QUERY_KEY = 'paper-account';
export const PAPER_ORDERS_QUERY_KEY = 'paper-orders';

/**
 * Server paper account for signed-in users (spec 0018 client wiring).
 * Screens never touch tokens: this hook reads them through the auth
 * provider (`getAccessToken`, refresh-aware) exactly like the sessions
 * screen, expires the local session on a definitive server rejection,
 * and invalidates the account/orders queries after any confirmed
 * mutation so balances refresh from the ledger-derived read.
 *
 * Signed-out use stays on the on-device path (`usePaperAccount`); this
 * hook simply stays disabled and reports `signedIn: false`.
 */
export function useServerPaperAccount(options: { fetchOrders?: boolean } = {}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const signedIn = auth.status === 'signed-in';
  const withOrders = options.fetchOrders ?? false;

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

  const ordersQuery = useQuery<PaperOrderPage, ApiError>({
    queryKey: [PAPER_ORDERS_QUERY_KEY, auth.sessionId],
    enabled: signedIn && withOrders,
    retry: false,
    queryFn: () => withToken((token) => fetchServerPaperOrders(token, { limit: 25 })),
  });

  const invalidatePaperQueries = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: [PAPER_ACCOUNT_QUERY_KEY] });
    await queryClient.invalidateQueries({ queryKey: [PAPER_ORDERS_QUERY_KEY] });
  }, [queryClient]);

  /** Places one idempotent server paper order. Throws ApiError on failure. */
  const placeOrder = useCallback(
    async (input: PaperOrderCreate): Promise<PaperOrderResult> => {
      const result = await withToken((token) => createServerPaperOrder(token, input));
      await invalidatePaperQueries();
      return result;
    },
    [invalidatePaperQueries, withToken],
  );

  /** Moves server paper cash by exact lamports. Throws ApiError on failure. */
  const moveCash = useCallback(
    async (input: PaperCashCreate): Promise<PaperCashResult> => {
      const result = await withToken((token) => moveServerPaperCash(token, input));
      await invalidatePaperQueries();
      return result;
    },
    [invalidatePaperQueries, withToken],
  );

  return {
    signedIn,
    account: accountQuery.data ?? null,
    accountLoading: signedIn && accountQuery.isLoading,
    accountError: accountQuery.error ?? null,
    orders: ordersQuery.data?.orders ?? null,
    ordersLoading: signedIn && withOrders && ordersQuery.isLoading,
    ordersError: ordersQuery.error ?? null,
    placeOrder,
    moveCash,
    refreshAccount: () => queryClient.invalidateQueries({ queryKey: [PAPER_ACCOUNT_QUERY_KEY] }),
    refreshOrders: () => queryClient.invalidateQueries({ queryKey: [PAPER_ORDERS_QUERY_KEY] }),
  };
}

export type UseServerPaperAccount = ReturnType<typeof useServerPaperAccount>;
