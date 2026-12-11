import { describe, expect, it } from 'vitest';

import { deriveLivePositions } from '../../src/server/live/derive';
import type { LedgerEntryLike } from '../../src/server/paper/ledger';

const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOL = 1_000_000_000n;

function entry(
  overrides: Partial<LedgerEntryLike> & Pick<LedgerEntryLike, 'activityType' | 'quantityDeltaAtomic'>,
): LedgerEntryLike {
  return {
    sourceKind: 'live_chain',
    sourceKey: `sig-${Math.random().toString(36).slice(2)}`,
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

describe('deriveLivePositions', () => {
  it('realizes FIFO profit on known-basis sells and keeps the remainder basis', () => {
    const positions = deriveLivePositions([
      entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: new Date('2026-01-01T00:00:00Z') }),
      entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: (2n * SOL).toString(), occurredAt: new Date('2026-01-02T00:00:00Z') }),
      entry({ activityType: 'sell', quantityDeltaAtomic: '-150000', valueSolLamports: (3n * SOL).toString(), occurredAt: new Date('2026-01-03T00:00:00Z') }),
    ]);
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({
      quantityAtomic: 50_000n,
      knownCostBasisLamports: SOL,
      costBasisStatus: 'known',
      realizedKnownLamports: SOL,
      realizedStatus: 'known',
    });
  });

  it('reports realized profit minus floored partial-lot basis exactly', () => {
    const positions = deriveLivePositions([
      entry({ activityType: 'buy', quantityDeltaAtomic: '3', valueSolLamports: '10', occurredAt: new Date('2026-01-01T00:00:00Z') }),
      entry({ activityType: 'sell', quantityDeltaAtomic: '-1', valueSolLamports: '5', occurredAt: new Date('2026-01-02T00:00:00Z') }),
    ]);
    // Basis taken floored: 10 * 1/3 = 3; remainder lot keeps 7.
    expect(positions[0]!.realizedKnownLamports).toBe(2n);
    expect(positions[0]!.knownCostBasisLamports).toBe(7n);
  });

  it('shows transfer-in basis as unknown, never zero', () => {
    const positions = deriveLivePositions([
      entry({ activityType: 'transfer_in', quantityDeltaAtomic: '100000' }),
    ]);
    expect(positions[0]).toMatchObject({
      quantityAtomic: 100_000n,
      unknownBasisQuantityAtomic: 100_000n,
      knownCostBasisLamports: 0n,
      costBasisStatus: 'unknown',
    });
  });

  it('marks mixed known and transferred holdings partial', () => {
    const positions = deriveLivePositions([
      entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: new Date('2026-01-01T00:00:00Z') }),
      entry({ activityType: 'transfer_in', quantityDeltaAtomic: '100000', occurredAt: new Date('2026-01-02T00:00:00Z') }),
    ]);
    expect(positions[0]!.costBasisStatus).toBe('partial');
    expect(positions[0]!.unknownBasisQuantityAtomic).toBe(100_000n);
  });

  it('realizes only the known portion when a sell spans unknown lots', () => {
    const positions = deriveLivePositions([
      entry({ activityType: 'transfer_in', quantityDeltaAtomic: '100000', occurredAt: new Date('2026-01-01T00:00:00Z') }),
      entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: new Date('2026-01-02T00:00:00Z') }),
      entry({ activityType: 'sell', quantityDeltaAtomic: '-150000', valueSolLamports: (3n * SOL).toString(), occurredAt: new Date('2026-01-03T00:00:00Z') }),
    ]);
    // First 100k unknown, next 50k known (basis 0.5 SOL, proceeds share 1 SOL).
    expect(positions[0]!.realizedStatus).toBe('partial');
    expect(positions[0]!.realizedKnownLamports).toBe(SOL / 2n);
  });

  it('reports outflows beyond recorded lots as a negative unknown deficit', () => {
    const positions = deriveLivePositions([
      entry({ activityType: 'sell', quantityDeltaAtomic: '-50000', valueSolLamports: SOL.toString() }),
    ]);
    expect(positions[0]).toMatchObject({
      quantityAtomic: -50_000n,
      unknownBasisQuantityAtomic: 50_000n,
      costBasisStatus: 'unknown',
      realizedStatus: 'unknown',
    });
  });

  it('omits fully closed positions from the holdings list', () => {
    const positions = deriveLivePositions([
      entry({ activityType: 'buy', quantityDeltaAtomic: '100000', valueSolLamports: SOL.toString(), occurredAt: new Date('2026-01-01T00:00:00Z') }),
      entry({ activityType: 'sell', quantityDeltaAtomic: '-100000', valueSolLamports: (2n * SOL).toString(), occurredAt: new Date('2026-01-02T00:00:00Z') }),
    ]);
    expect(positions).toEqual([]);
  });

  it('ignores SOL cash and network-fee rows and other source kinds', () => {
    const positions = deriveLivePositions([
      entry({ normalizedMint: 'SOL', sourceMint: 'SOL', activityType: 'network_fee', quantityDeltaAtomic: '-5000' }),
      entry({ sourceKind: 'paper_fill', activityType: 'buy', quantityDeltaAtomic: '100', valueSolLamports: '1' }),
    ]);
    expect(positions).toEqual([]);
  });

  it('orders positions by normalized mint', () => {
    const a = '11111111111111111111111111111111';
    const b = '22222222222222222222222222222222';
    const positions = deriveLivePositions([
      entry({ normalizedMint: b, sourceMint: b, activityType: 'transfer_in', quantityDeltaAtomic: '1' }),
      entry({ normalizedMint: a, sourceMint: a, activityType: 'transfer_in', quantityDeltaAtomic: '1' }),
    ]);
    expect(positions.map((p) => p.normalizedMint)).toEqual([a, b]);
  });
});
