import { QueryClient } from '@tanstack/react-query';

export const CACHE_MAX_AGE_MS = 60_000;
export const CACHE_BUSTER = 'pumppilot.feed.v1';
export const QUERY_CACHE_KEY = 'pumppilot.query.cache';

export const FEED_QUERY_KEY = ['market', 'tokens'] as const;
export const TOKEN_QUERY_KEY = 'market.token' as const;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // The wrapper owns retries. Query level retries would double them.
        retry: false,
        staleTime: CACHE_MAX_AGE_MS,
        gcTime: 5 * CACHE_MAX_AGE_MS,
      },
    },
  });
}
