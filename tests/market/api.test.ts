import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fetchMarketToken,
  fetchMarketTokens,
  ApiError,
  MarketApiError,
} from '../../src/features/market/api';
import {
  ApiError as SharedApiError,
  isOfflineError,
  isRetryableError,
  MAX_RETRIES,
  REQUEST_TIMEOUT_MS,
  retryDelayCap,
  retryDelayWithJitter,
  RETRY_BASE_MS,
  RETRY_CAP_MS,
} from '../../src/services/data-api';

const token = {
  mint: 'So11111111111111111111111111111111111111112',
  bondingCurve: null,
  name: 'Token',
  symbol: 'TOK',
  creator: '11111111111111111111111111111111',
  mintAuthority: null,
  freezeAuthority: null,
  supplyAtomic: null,
  riskCapturedAt: null,
  topHolderShareBps: null,
  largestAccountsReturned: null,
  holdersCapturedAt: null,
  metadataUri: '',
  createdAtSeconds: '1',
  firstSeenAt: '2026-12-07T00:00:00.000Z',
  firstSeenSlot: 1,
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('market API fetchers', () => {
  it('fetches a paginated token list from the configured Pump Pilot server', async () => {
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://pump-pilot.example');
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ tokens: [token], nextCursor: null }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchMarketTokens({ limit: 10 })).resolves.toEqual({
      tokens: [token],
      nextCursor: null,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://pump-pilot.example/api/tokens?limit=10',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  it('validates token addresses before sending a request', async () => {
    await expect(fetchMarketToken('not-a-mint')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_MINT',
      status: 400,
    });
  });

  it('rejects invalid server payloads explicitly', async () => {
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://pump-pilot.example');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ tokens: [{ ...token, firstSeenSlot: 'bad' }] }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    await expect(fetchMarketTokens()).rejects.toEqual(
      expect.objectContaining({
        name: 'ApiError',
        code: 'INVALID_RESPONSE',
      }),
    );
  });

  it('requires HTTPS for non local server origins', async () => {
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'http://pump-pilot.example');

    await expect(fetchMarketTokens()).rejects.toBeInstanceOf(ApiError);
  });

  it('uses one error class for the app', () => {
    expect(MarketApiError).toBe(ApiError);
    expect(ApiError).toBe(SharedApiError);
  });
});

describe('error envelope parsing', () => {
  it('preserves the server code and status for a failed response', async () => {
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://pump-pilot.example');
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'INVALID_CURSOR', message: 'Bad cursor' } }), {
        status: 400,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchMarketTokens({ cursor: 'bad' })).rejects.toMatchObject({
      code: 'INVALID_CURSOR',
      status: 400,
      message: 'Bad cursor',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps a missing error code to UNKNOWN with status zero', async () => {
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://pump-pilot.example');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'No code here' } }), { status: 400 }),
      ),
    );

    await expect(fetchMarketTokens()).rejects.toMatchObject({ code: 'UNKNOWN', status: 0 });
  });
});

describe('offline and retry policy', () => {
  it('labels only network and timeout codes as offline', () => {
    expect(isOfflineError(new ApiError('x', 0, 'NETWORK_ERROR'))).toBe(true);
    expect(isOfflineError(new ApiError('x', 0, 'REQUEST_TIMEOUT'))).toBe(true);
    expect(isOfflineError(new ApiError('x', 503, 'MARKET_UNAVAILABLE'))).toBe(false);
    expect(isOfflineError(new ApiError('x', 0, 'API_NOT_CONFIGURED'))).toBe(false);
    expect(isRetryableError(new ApiError('x', 503, 'MARKET_UNAVAILABLE'))).toBe(true);
    expect(isRetryableError(new ApiError('x', 400, 'INVALID_CURSOR'))).toBe(false);
  });

  it('bounds exponential delay with a cap and full jitter', () => {
    expect(retryDelayCap(0)).toBe(RETRY_BASE_MS);
    expect(retryDelayCap(1)).toBe(RETRY_BASE_MS * 2);
    expect(retryDelayCap(20)).toBe(RETRY_CAP_MS);

    const random = vi.fn(() => 0.5);
    expect(retryDelayWithJitter(0, random)).toBe(RETRY_BASE_MS / 2);
    expect(retryDelayWithJitter(1, random)).toBe(RETRY_BASE_MS);
  });

  it('retries a network error at most two times', async () => {
    vi.useFakeTimers();
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://pump-pilot.example');
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const pending = fetchMarketTokens();
    const assertion = expect(pending).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(MAX_RETRIES + 1);
  });

  it('aborts a request past the timeout', async () => {
    vi.useFakeTimers();
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://pump-pilot.example');
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const pending = fetchMarketTokens();
    const assertion = expect(pending).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT', status: 0 });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS * (MAX_RETRIES + 1) + 5_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(MAX_RETRIES + 1);
  });
});
