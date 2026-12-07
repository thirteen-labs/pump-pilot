import {
  MarketTokenPageSchema,
  MarketTokenSchema,
  type MarketToken,
  type MarketTokenPage,
} from './contracts';
import type { z } from 'zod';

// Host aliases for local development: desktop, iOS simulator, Android emulator
// and Android emulator loopback over IPv6.
const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2', '[::1]', '::1']);

export class MarketApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'MarketApiError';
  }
}

function getApiUrl(path: string): string {
  const configuredOrigin = process.env.EXPO_PUBLIC_API_URL?.trim();

  if (!configuredOrigin) {
    if (typeof window !== 'undefined') {
      return path;
    }

    throw new MarketApiError(
      'EXPO_PUBLIC_API_URL must be configured for native builds.',
      0,
      'API_NOT_CONFIGURED',
    );
  }

  let origin: URL;
  try {
    origin = new URL(configuredOrigin);
  } catch {
    throw new MarketApiError(
      'EXPO_PUBLIC_API_URL must be a valid absolute URL.',
      0,
      'INVALID_API_URL',
    );
  }

  const isSecure = origin.protocol === 'https:';
  const isLocalHttp = origin.protocol === 'http:' && LOCAL_HTTP_HOSTS.has(origin.hostname);
  if (!isSecure && !isLocalHttp) {
    throw new MarketApiError(
      'The API URL must use HTTPS outside local development.',
      0,
      'INSECURE_API_URL',
    );
  }

  return new URL(path, origin).toString();
}

async function requestJson<T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(getApiUrl(path), {
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (error) {
    if (error instanceof MarketApiError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }

    throw new MarketApiError(
      'The market server could not be reached.',
      0,
      'NETWORK_ERROR',
    );
  }

  if (!response.ok) {
    throw new MarketApiError(
      'The market server could not complete the request.',
      response.status,
      'REQUEST_FAILED',
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new MarketApiError(
      'The market server returned an invalid response.',
      response.status,
      'INVALID_RESPONSE',
    );
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new MarketApiError(
      'The market server returned an invalid response.',
      response.status,
      'INVALID_RESPONSE',
    );
  }
  return parsed.data;
}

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

export async function fetchMarketToken(
  mint: string,
  options: { signal?: AbortSignal } = {},
): Promise<MarketToken> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    throw new MarketApiError(
      'The token address is invalid.',
      400,
      'INVALID_MINT',
    );
  }

  return requestJson(
    `/api/tokens/${encodeURIComponent(mint)}`,
    MarketTokenSchema,
    options.signal,
  );
}
