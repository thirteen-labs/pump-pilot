import { describe, expect, it } from 'vitest';

import { deriveTrackedMetrics, type TrackedTradeLike } from '../../src/server/tracked/derive';

const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOL = 1_000_000_000n;
let seq = 0;

function entry(
  overrides: Partial<TrackedTradeLike> & Pick<TrackedTradeLike, 'activityType' | 'quantityDeltaAtomic'>,
): TrackedTradeLike {
  seq += 1;
  return {
    signature: `sig-${seq}`,
    entryIndex: 0,
    normalizedMint: MINT,
    sourceMint: MINT,
    tokenDecimals: 6,
    valueSolLamports: null,
    swapFeeLamports: null,
    occurredAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function daysAfter(days: number): Date {
  return new Date(Date.UTC(2026, 0, 1) + days * 86_400_000);
}

function closedTrades(count: number, spanDays: number) {
  const entries: TrackedTradeLike[] = [];
  for (let i = 0; i < count; i += 1) {
    const buyAt = daysAfter(0);
    const sellAt = daysAfter(spanDays);
    entries.push(
      entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: buyAt }),
      entry({ activityType: 'sell', quantityDeltaAtomic: '-100000', valueSolLamports: (2n * SOL).toString(), occurredAt: sellAt }),
    );
  }
  return entries;
}

describe('deriveTrackedMetrics', () => {
  it('realizes known basis profit, counts wins, and measures hold time', () => {
    const result = deriveTrackedMetrics(
      [
        entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: daysAfter(0) }),
        entry({ activityType: 'sell', quantityDeltaAtomic: '-100000', valueSolLamports: (2n * SOL).toString(), occurredAt: daysAfter(10) }),
      ],
      { syncState: 'ready', historyIncomplete: false },
    );
    expect(result.closedTradeCount).toBe(1);
    expect(result.totalTradeCount).toBe(2);
    expect(result.realizedKnownLamports).toBe(SOL);
    expect(result.winCount).toBe(1);
    expect(result.lossCount).toBe(0);
    expect(result.averageHoldSeconds).toBe(10 * 86_400);
    expect(result.basisStatus).toBe('known');
    expect(result.firstTradeAt).toEqual(daysAfter(0));
    expect(result.lastTradeAt).toEqual(daysAfter(10));
  });

  it('keeps realised profit null and basis unknown when no portion is known', () => {
    const result = deriveTrackedMetrics(
      [
        entry({ activityType: 'transfer_in', quantityDeltaAtomic: '100000', occurredAt: daysAfter(0) }),
        entry({ activityType: 'transfer_out', quantityDeltaAtomic: '-100000', occurredAt: daysAfter(1) }),
      ],
      { syncState: 'ready', historyIncomplete: false },
    );
    expect(result.closedTradeCount).toBe(0);
    expect(result.totalTradeCount).toBe(2);
    expect(result.realizedKnownLamports).toBeNull();
    expect(result.basisStatus).toBe('unknown');
    expect(result.averageHoldSeconds).toBeNull();
    expect(result.eligible).toBe(false);
  });

  it('marks a sell partial when only some matched lots have known basis', () => {
    const result = deriveTrackedMetrics(
      [
        entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: daysAfter(0), signature: 'buy-known', entryIndex: 0 }),
        entry({ activityType: 'transfer_in', quantityDeltaAtomic: '100000', occurredAt: daysAfter(1), signature: 'in-unknown', entryIndex: 0 }),
        entry({ activityType: 'sell', quantityDeltaAtomic: '-200000', valueSolLamports: (3n * SOL).toString(), occurredAt: daysAfter(2), signature: 'sell-mixed', entryIndex: 0 }),
      ],
      { syncState: 'ready', historyIncomplete: false },
    );
    // FIFO: first 100000 (known, basis 1 SOL) gets 1.5 SOL proceeds;
    // second 100000 (unknown) gets 1.5 SOL but stays unknown.
    expect(result.closedTradeCount).toBe(1);
    expect(result.realizedKnownLamports).toBe(SOL / 2n);
    expect(result.basisStatus).toBe('partial');
    expect(result.perEntryBasis.find((e) => e.signature === 'sell-mixed')?.basisStatus).toBe('partial');
    expect(result.perEntryBasis.find((e) => e.signature === 'in-unknown')?.basisStatus).toBe('unknown');
  });

  it('adds swap fees to buy basis and deducts them from sell proceeds', () => {
    const result = deriveTrackedMetrics(
      [
        entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), swapFeeLamports: '100', occurredAt: daysAfter(0) }),
        entry({ activityType: 'sell', quantityDeltaAtomic: '-100000', valueSolLamports: (2n * SOL).toString(), swapFeeLamports: '50', occurredAt: daysAfter(1) }),
      ],
      { syncState: 'ready', historyIncomplete: false },
    );
    expect(result.realizedKnownLamports).toBe(SOL - 150n);
  });

  it('excludes SOL and network fee legs from the total trade count', () => {
    const result = deriveTrackedMetrics(
      [
        entry({ activityType: 'transfer_in', normalizedMint: 'SOL', quantityDeltaAtomic: '5000', occurredAt: daysAfter(0) }),
        entry({ activityType: 'network_fee', normalizedMint: 'SOL', quantityDeltaAtomic: '-5000', occurredAt: daysAfter(0) }),
        entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: daysAfter(0) }),
      ],
      { syncState: 'ready', historyIncomplete: false },
    );
    expect(result.totalTradeCount).toBe(1);
    expect(result.lastActiveAt).toEqual(daysAfter(0));
  });

  it('gates eligibility at 20 closed trades over at least 30 days', () => {
    const eligible = deriveTrackedMetrics(closedTrades(20, 30), { syncState: 'ready', historyIncomplete: false });
    expect(eligible.closedTradeCount).toBe(20);
    expect(eligible.eligible).toBe(true);

    const tooFew = deriveTrackedMetrics(closedTrades(19, 30), { syncState: 'ready', historyIncomplete: false });
    expect(tooFew.eligible).toBe(false);

    const tooYoung = deriveTrackedMetrics(closedTrades(20, 29), { syncState: 'ready', historyIncomplete: false });
    expect(tooYoung.eligible).toBe(false);
  });

  it('counts a break-even close as closed but neither win nor loss', () => {
    const result = deriveTrackedMetrics(
      [
        entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: daysAfter(0) }),
        entry({ activityType: 'sell', quantityDeltaAtomic: '-100000', valueSolLamports: SOL.toString(), occurredAt: daysAfter(1) }),
      ],
      { syncState: 'ready', historyIncomplete: false },
    );
    expect(result.closedTradeCount).toBe(1);
    expect(result.winCount).toBe(0);
    expect(result.lossCount).toBe(0);
    expect(result.realizedKnownLamports).toBe(0n);
    expect(result.basisStatus).toBe('known');
  });

  it('keeps eligibility false when one closed portion has partial basis', () => {
    const entries = closedTrades(20, 30);
    entries.push(
      entry({ activityType: 'transfer_in', quantityDeltaAtomic: '100000', occurredAt: daysAfter(0) }),
      entry({ activityType: 'sell', quantityDeltaAtomic: '-100000', valueSolLamports: (2n * SOL).toString(), occurredAt: daysAfter(30) }),
    );
    const result = deriveTrackedMetrics(entries, { syncState: 'ready', historyIncomplete: false });
    expect(result.closedTradeCount).toBe(20);
    expect(result.basisStatus).toBe('partial');
    expect(result.eligible).toBe(false);
  });

  it('blocks eligibility when the sync is not ready or history is incomplete', () => {
    const notReady = deriveTrackedMetrics(closedTrades(20, 30), { syncState: 'incomplete', historyIncomplete: false });
    expect(notReady.eligible).toBe(false);
    const incomplete = deriveTrackedMetrics(closedTrades(20, 30), { syncState: 'ready', historyIncomplete: true });
    expect(incomplete.eligible).toBe(false);
  });
});
