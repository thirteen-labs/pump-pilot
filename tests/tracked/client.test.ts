import { describe, expect, it } from 'vitest';

import { NETWORK_COPY } from '../../src/features/auth/client';
import type {
  TrackedWalletEntry,
  TrackedWalletTrade,
} from '../../src/features/tracked-wallet/contracts';
import {
  flattenTrackedTrades,
  flattenTrackedWallets,
  trackedApiErrorMessage,
} from '../../src/features/tracked-wallet/server-client';
import { ApiError } from '../../src/services/data-api';

const AT = '2026-01-01T00:00:00.000Z';

function entry(id: string): TrackedWalletEntry {
  return {
    id: `00000000-0000-4000-8000-${id.padStart(12, '0')}`,
    walletAddress: '7JXZxeQ2TUjJyZw1mdME2GYNeWvyUE6SmiSw39NJMxZs',
    label: null,
    syncState: 'ready',
    lastSyncRequestedAt: null,
    lastSyncedAt: AT,
    metrics: {
      closedTradeCount: 0,
      totalTradeCount: 0,
      winCount: 0,
      lossCount: 0,
      realizedKnownLamports: null,
      basisStatus: 'unknown',
      averageHoldSeconds: null,
      firstTradeAt: null,
      lastTradeAt: null,
      lastActiveAt: null,
      eligible: false,
      historyIncomplete: false,
      computedAt: AT,
    },
  };
}

function trade(id: string): TrackedWalletTrade {
  return {
    id: `00000000-0000-4000-8000-${id.padStart(12, '0')}`,
    activityType: 'buy',
    normalizedMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    sourceMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    tokenDecimals: 6,
    quantityDeltaAtomic: '100000',
    valueSolLamports: '1000000000',
    swapFeeLamports: null,
    timestamp: AT,
    basisStatus: 'known',
    symbol: 'USDC',
    name: 'USD Coin',
  };
}

describe('flattenTrackedWallets', () => {
  it('dedupes entries by id across pages and keeps first seen order', () => {
    const a = entry('1');
    const b = entry('2');
    const c = entry('3');
    const flat = flattenTrackedWallets([
      { entries: [a, b], nextCursor: 'x' },
      { entries: [b, c], nextCursor: null },
    ]);
    expect(flat.map((e) => e.id)).toEqual([a.id, b.id, c.id]);
  });

  it('returns an empty list for empty pages', () => {
    expect(flattenTrackedWallets([{ entries: [], nextCursor: null }])).toEqual([]);
  });
});

describe('flattenTrackedTrades', () => {
  it('dedupes trades by id across pages', () => {
    const a = trade('1');
    const b = trade('2');
    const flat = flattenTrackedTrades([
      { trades: [a], nextCursor: 'x' },
      { trades: [a, b], nextCursor: null },
    ]);
    expect(flat.map((t) => t.id)).toEqual([a.id, b.id]);
  });
});

describe('trackedApiErrorMessage', () => {
  it('maps a session failure to sign in again copy', () => {
    const message = trackedApiErrorMessage(new ApiError('bad token', 401, 'SESSION_INVALID'));
    expect(message).toContain('session is no longer valid');
  });

  it('maps a sync cooldown to retry copy with the wait seconds', () => {
    const message = trackedApiErrorMessage(new ApiError('slow down', 429, 'SYNC_RATE_LIMITED', 42));
    expect(message).toContain('42');
  });

  it('passes through a plain client error message', () => {
    const message = trackedApiErrorMessage(
      new ApiError('Tracked wallet not found.', 404, 'TRACKED_WALLET_NOT_FOUND'),
    );
    expect(message).toBe('Tracked wallet not found.');
  });

  it('maps the unavailable code to temporary unavailable copy', () => {
    const message = trackedApiErrorMessage(
      new ApiError('down', 503, 'TRACKED_WALLET_UNAVAILABLE'),
    );
    expect(message).toContain('temporarily unavailable');
  });

  it('maps an offline failure to network copy', () => {
    const message = trackedApiErrorMessage(new ApiError('offline', 0, 'NETWORK_ERROR'));
    expect(message).toBe(NETWORK_COPY);
  });

  it('maps an unknown error to temporary unavailable copy', () => {
    const message = trackedApiErrorMessage(new Error('boom'));
    expect(message).toContain('temporarily unavailable');
  });
});
