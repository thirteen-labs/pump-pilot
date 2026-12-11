import { describe, expect, it } from 'vitest';

import {
  TrackedWalletAddSchema,
  TrackedWalletEntrySchema,
  TrackedWalletMetricsSchema,
  TrackedWalletTradeSchema,
} from '../../src/features/tracked-wallet/contracts';

const ADDRESS = '7JXZxeQ2TUjJyZw1mdME2GYNeWvyUE6SmiSw39NJMxZs';
const AT = '2026-01-01T00:00:00.000Z';

function metrics(overrides: Record<string, unknown> = {}) {
  return {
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
    ...overrides,
  };
}

describe('TrackedWalletAddSchema (AC-1)', () => {
  it('trims a pasted address and a label with surrounding spaces', () => {
    const parsed = TrackedWalletAddSchema.parse({
      walletAddress: `  ${ADDRESS}  `,
      label: '  Smoke Wallet  ',
    });
    expect(parsed.walletAddress).toBe(ADDRESS);
    expect(parsed.label).toBe('Smoke Wallet');
  });

  it('rejects an address that is too short after trimming', () => {
    expect(() => TrackedWalletAddSchema.parse({ walletAddress: '  abc  ' })).toThrow();
  });

  it('rejects a label over 64 characters', () => {
    expect(() =>
      TrackedWalletAddSchema.parse({ walletAddress: ADDRESS, label: 'x'.repeat(65) }),
    ).toThrow();
  });

  it('accepts a label of exactly 64 characters', () => {
    const parsed = TrackedWalletAddSchema.parse({
      walletAddress: ADDRESS,
      label: 'x'.repeat(64),
    });
    expect(parsed.label).toHaveLength(64);
  });
});

describe('TrackedWalletMetricsSchema (AC-4, AC-5)', () => {
  it('accepts the honest initial snapshot with null realised profit', () => {
    const parsed = TrackedWalletMetricsSchema.parse(metrics());
    expect(parsed.realizedKnownLamports).toBeNull();
    expect(parsed.basisStatus).toBe('unknown');
    expect(parsed.eligible).toBe(false);
  });

  it('accepts a negative realised profit as a signed atomic string', () => {
    const parsed = TrackedWalletMetricsSchema.parse(
      metrics({ realizedKnownLamports: '-500', closedTradeCount: 3 }),
    );
    expect(parsed.realizedKnownLamports).toBe('-500');
  });

  it('rejects a fractional realised profit', () => {
    expect(() =>
      TrackedWalletMetricsSchema.parse(metrics({ realizedKnownLamports: '1.5' })),
    ).toThrow();
  });

  it('rejects negative trade counts', () => {
    expect(() => TrackedWalletMetricsSchema.parse(metrics({ closedTradeCount: -1 }))).toThrow();
  });

  it('rejects a negative average hold', () => {
    expect(() => TrackedWalletMetricsSchema.parse(metrics({ averageHoldSeconds: -1 }))).toThrow();
  });
});

describe('TrackedWalletTradeSchema (AC-4, AC-5)', () => {
  function trade(overrides: Record<string, unknown> = {}) {
    return {
      id: '00000000-0000-4000-8000-000000000001',
      activityType: 'sell',
      normalizedMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      sourceMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      tokenDecimals: 6,
      quantityDeltaAtomic: '-100000',
      valueSolLamports: '2000000000',
      swapFeeLamports: null,
      timestamp: AT,
      basisStatus: 'known',
      symbol: 'USDC',
      name: 'USD Coin',
      ...overrides,
    };
  }

  it('accepts a signed quantity with an unsigned SOL value', () => {
    const parsed = TrackedWalletTradeSchema.parse(trade());
    expect(parsed.quantityDeltaAtomic).toBe('-100000');
    expect(parsed.valueSolLamports).toBe('2000000000');
  });

  it('rejects a negative SOL value', () => {
    expect(() => TrackedWalletTradeSchema.parse(trade({ valueSolLamports: '-5' }))).toThrow();
  });

  it('rejects token decimals above 18', () => {
    expect(() => TrackedWalletTradeSchema.parse(trade({ tokenDecimals: 19 }))).toThrow();
  });

  it('accepts not_applicable basis for SOL and fee legs', () => {
    const parsed = TrackedWalletTradeSchema.parse(trade({ basisStatus: 'not_applicable' }));
    expect(parsed.basisStatus).toBe('not_applicable');
  });
});

describe('TrackedWalletEntrySchema (AC-5)', () => {
  it('rejects a sync state outside the known set', () => {
    expect(() =>
      TrackedWalletEntrySchema.parse({
        id: '00000000-0000-4000-8000-000000000001',
        walletAddress: ADDRESS,
        label: null,
        syncState: 'synced',
        lastSyncRequestedAt: null,
        lastSyncedAt: null,
        metrics: metrics(),
      }),
    ).toThrow();
  });
});
