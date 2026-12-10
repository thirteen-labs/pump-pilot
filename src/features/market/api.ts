import { ApiError, requestJson } from '../../services/data-api';

import {
  MarketTokenPageSchema,
  MarketTokenSchema,
  type MarketToken,
  type MarketTokenPage,
} from './contracts';

export { ApiError, ApiError as MarketApiError } from '../../services/data-api';

export async function fetchMarketTokens(options: {
  limit?: number;
  cursor?: string;
  signal?: AbortSignal;
} = {}): Promise<MarketTokenPage> {
  const search = new URLSearchParams();
  if (options.limit !== undefined) search.set('limit', String(options.limit));
  if (options.cursor) search.set('cursor', options.cursor);
  const query = search.size > 0 ? `?${search.toString()}` : '';

  return requestJson(
    `/api/tokens${query}`,
    MarketTokenPageSchema,
    options.signal,
  );
}

export async function fetchMarketTokensByCreator(
  creator: string,
  options: { limit?: number; signal?: AbortSignal } = {},
): Promise<MarketTokenPage> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(creator)) {
    throw new ApiError('The creator address is invalid.', 400, 'INVALID_CREATOR');
  }
  const search = new URLSearchParams({ creator });
  if (options.limit !== undefined) search.set('limit', String(options.limit));

  return requestJson(
    `/api/tokens?${search.toString()}`,
    MarketTokenPageSchema,
    options.signal,
  );
}

export async function fetchMarketToken(
  mint: string,
  options: { signal?: AbortSignal } = {},
): Promise<MarketToken> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    throw new ApiError('The token address is invalid.', 400, 'INVALID_MINT');
  }

  return requestJson(
    `/api/tokens/${encodeURIComponent(mint)}`,
    MarketTokenSchema,
    options.signal,
  );
}
