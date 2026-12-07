import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMarketToken, fetchMarketTokens, MarketApiError } from '../../src/features/market/api';

const token = {
  mint: 'So11111111111111111111111111111111111111112',
  name: 'Token',
  symbol: 'TOK',
  creator: '11111111111111111111111111111111',
  metadataUri: '',
  createdAtSeconds: '1',
  firstSeenAt: '2026-12-07T00:00:00.000Z',
  firstSeenSlot: 1,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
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
      name: 'MarketApiError',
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
        name: 'MarketApiError',
        code: 'INVALID_RESPONSE',
      }),
    );
  });

  it('requires HTTPS for non local server origins', async () => {
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'http://pump-pilot.example');

    await expect(fetchMarketTokens()).rejects.toBeInstanceOf(MarketApiError);
  });
});
