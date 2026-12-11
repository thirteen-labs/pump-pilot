import { describe, expect, it } from 'vitest';

import {
  flattenLiveHistory,
  flattenLivePositions,
  invalidateLiveQueries,
  LIVE_HISTORY_QUERY_KEY,
  LIVE_POSITIONS_QUERY_KEY,
  liveApiErrorMessage,
} from '../../src/features/portfolio/server-client';
import {
  isSolanaPublicKey,
  parseSolanaPublicKey,
  shortAddressLabel,
} from '../../src/features/portfolio/wallet';
import { ApiError } from '../../src/services/data-api';
import type {
  LiveHistoryPage,
  LivePositionsPage,
} from '../../src/features/portfolio/contracts';

describe('parseSolanaPublicKey', () => {
  it('accepts real 32-byte base58 public keys', () => {
    for (const address of [
      'So11111111111111111111111111111111111111112',
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      '11111111111111111111111111111111',
      'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump',
    ]) {
      expect(parseSolanaPublicKey(address)).toEqual({ ok: true, address });
      expect(isSolanaPublicKey(address)).toBe(true);
    }
  });

  it('trims surrounding whitespace', () => {
    const address = 'So11111111111111111111111111111111111111112';
    expect(parseSolanaPublicKey(`  ${address} `)).toEqual({ ok: true, address });
  });

  it('rejects short, overlong, and non-base58 inputs', () => {
    expect(parseSolanaPublicKey('').ok).toBe(false);
    expect(parseSolanaPublicKey('abc').ok).toBe(false);
    // 44 max chars but decodes beyond 32 bytes.
    expect(parseSolanaPublicKey('z'.repeat(44)).ok).toBe(false);
    // 0, O, I, l are not in the base58 alphabet.
    expect(parseSolanaPublicKey('0OIl1111111111111111111111111111').ok).toBe(false);
    expect(parseSolanaPublicKey('So1111111111111111111111111111111111111111l2').ok).toBe(false);
  });

  it('shortens labels without changing short values', () => {
    expect(shortAddressLabel('So11111111111111111111111111111111111111112')).toBe('So11…1112');
    expect(shortAddressLabel('SOL')).toBe('SOL');
  });
});

function livePosition(mint: string): LivePositionsPage['positions'][number] {
  return {
    normalizedMint: mint,
    sourceMint: mint,
    symbol: '',
    name: mint,
    tokenDecimals: 6,
    quantityAtomic: '100',
    quantity: '0.0001',
    costBasisStatus: 'unknown',
    knownCostBasisSol: null,
    unknownBasisQuantityAtomic: '100',
    realizedPnlStatus: 'known',
    realizedPnlSol: '0',
    marketValueSol: null,
    unrealizedPnlStatus: 'unknown',
    unrealizedPnlSol: null,
    priceStatus: 'unpriced',
    priceObservedAt: null,
  };
}

describe('live client flattening and errors', () => {
  it('dedupes positions by mint and history by entry id across pages', () => {
    const page1: LivePositionsPage = {
      mode: 'live',
      walletAddress: null,
      syncState: 'ready',
      lastSyncedAt: null,
      positions: [livePosition('AAA')],
      nextCursor: 'cursor',
    };
    const page2: LivePositionsPage = {
      ...page1,
      positions: [livePosition('AAA'), livePosition('BBB')],
      nextCursor: null,
    };
    expect(flattenLivePositions([page1, page2]).map((p) => p.normalizedMint)).toEqual(['AAA', 'BBB']);

    const item = {
      id: '00000000-0000-4000-8000-000000000001',
      activityType: 'buy' as const,
      normalizedMint: 'AAA',
      sourceMint: 'AAA',
      tokenDecimals: 6,
      quantityDeltaAtomic: '1',
      valueSolLamports: '1',
      swapFeeLamports: null,
      timestamp: '2026-01-01T00:00:00.000Z',
      basisStatus: 'known' as const,
    };
    const history: LiveHistoryPage = { activity: [item], nextCursor: null };
    expect(flattenLiveHistory([history, history])).toHaveLength(1);
  });

  it('invalidates both live query keys after a mutation', () => {
    const invalidated: string[] = [];
    invalidateLiveQueries({
      invalidateQueries: ({ queryKey }) => {
        invalidated.push(queryKey[0]);
        return Promise.resolve();
      },
    });
    expect(invalidated).toEqual([LIVE_POSITIONS_QUERY_KEY, LIVE_HISTORY_QUERY_KEY]);
  });

  it('maps sync cooldown and conflict codes to user copy', () => {
    expect(
      liveApiErrorMessage(new ApiError('x', 429, 'SYNC_RATE_LIMITED', 42)),
    ).toContain('42');
    expect(
      liveApiErrorMessage(new ApiError('A wallet sync is already running.', 409, 'SYNC_IN_PROGRESS')),
    ).toContain('already running');
    expect(
      liveApiErrorMessage(new ApiError('x', 503, 'LIVE_UNAVAILABLE')),
    ).toContain('temporarily unavailable');
  });
});
