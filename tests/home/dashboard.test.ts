import { describe, expect, it } from 'vitest';

import type { DashboardResponse } from '../../src/features/home/contracts';
import {
  HOME_DASHBOARD_UNAVAILABLE,
  mergeDashboardSnapshot,
  sectionData,
} from '../../src/features/home/dashboard';
import {
  lamportsToSolDecimal,
  solDecimalToLamports,
  sortActivityPreviews,
  sortPositionPreviews,
  sumLamportsOrNull,
  sumRealizedPnlLamports,
} from '../../src/server/dashboard/derive';

const AS_OF = '2026-12-11T10:00:00.000Z';

function wire(overrides: Partial<DashboardResponse> = {}): DashboardResponse {
  const available = <T,>(data: T) => ({ status: 'available' as const, asOf: AS_OF, data });
  const unavailable = { status: 'unavailable' as const, asOf: null, data: null };
  return {
    generatedAt: AS_OF,
    account: available({
      mode: 'paper',
      balanceSol: '1.5',
      exposureSol: null,
      realizedPnlSol: '0',
      unrealizedPnlSol: null,
      dailyLossSol: null,
    }),
    bot: unavailable,
    positions: available({ items: [] }),
    activity: available({ items: [] }),
    ...overrides,
  } as DashboardResponse;
}

describe('mergeDashboardSnapshot', () => {
  it('starts unavailable with no snapshot and no wire', () => {
    expect(mergeDashboardSnapshot(null, null)).toEqual(HOME_DASHBOARD_UNAVAILABLE);
  });

  it('marks held sections stale with their original asOf on a failed read', () => {
    const first = mergeDashboardSnapshot(null, wire());
    expect(sectionData(first.account)?.balanceSol).toBe('1.5');
    const failed = mergeDashboardSnapshot(first, null);
    expect(failed.account).toEqual({ status: 'stale', asOf: AS_OF, data: first.account.status === 'available' ? first.account.data : null });
    expect(failed.bot.status).toBe('unavailable');
  });

  it('never erases a validated section when the wire section is unavailable', () => {
    const first = mergeDashboardSnapshot(null, wire());
    const second = mergeDashboardSnapshot(
      first,
      wire({ account: { status: 'unavailable', asOf: null, data: null } }),
    );
    expect(second.account.status).toBe('stale');
    expect(sectionData(second.account)?.balanceSol).toBe('1.5');
    // A fresh available section always replaces held data.
    const refreshed = mergeDashboardSnapshot(second, wire());
    expect(refreshed.account.status).toBe('available');
  });
});

describe('dashboard pure derivations', () => {
  it('converts lamports to exact SOL decimals and back', () => {
    expect(lamportsToSolDecimal(1_500_000_000n)).toBe('1.5');
    expect(lamportsToSolDecimal(0n)).toBe('0');
    expect(lamportsToSolDecimal(-250_000_000n)).toBe('-0.25');
    expect(solDecimalToLamports('1.5')).toBe(1_500_000_000n);
    expect(solDecimalToLamports('-0.25')).toBe(-250_000_000n);
    expect(solDecimalToLamports(lamportsToSolDecimal(123_456_789n))).toBe(123_456_789n);
  });

  it('sums only when every value is known; empty is a validated zero', () => {
    expect(sumLamportsOrNull([])).toBe(0n);
    expect(sumLamportsOrNull([1n, 2n])).toBe(3n);
    expect(sumLamportsOrNull([1n, null])).toBeNull();
  });

  it('includes closed zero-quantity positions in realized P&L', () => {
    expect(
      sumRealizedPnlLamports([
        { realizedPnlLamports: '500000000' },
        { realizedPnlLamports: '-250000000' },
      ]),
    ).toBe(250_000_000n);
    // A fully closed book still reports its realized result, not zero.
    expect(sumRealizedPnlLamports([{ realizedPnlLamports: '-750000000' }])).toBe(-750_000_000n);
    expect(sumRealizedPnlLamports([])).toBe(0n);
  });

  it('orders positions by exposure desc, unavailable last, mint asc', () => {
    const items = [
      { normalizedMint: 'B'.repeat(32), displayLabel: 'B', exposureSol: null, unrealizedPnlSol: null, valuationAsOf: null },
      { normalizedMint: 'C'.repeat(32), displayLabel: 'C', exposureSol: '0.5', unrealizedPnlSol: null, valuationAsOf: null },
      { normalizedMint: 'A'.repeat(32), displayLabel: 'A', exposureSol: '2', unrealizedPnlSol: null, valuationAsOf: null },
    ];
    expect(sortPositionPreviews(items).map((i) => i.displayLabel)).toEqual(['A', 'C', 'B']);
  });

  it('orders activity by time desc, type asc, id asc', () => {
    const items = [
      { eventId: 'paper_order:2', eventType: 'Paper sell', tokenOrStrategyLabel: 'X', status: 'filled', occurredAt: AS_OF },
      { eventId: 'paper_order:1', eventType: 'Paper buy', tokenOrStrategyLabel: 'X', status: 'filled', occurredAt: AS_OF },
      { eventId: 'paper_order:3', eventType: 'Paper buy', tokenOrStrategyLabel: 'X', status: 'filled', occurredAt: '2026-12-11T09:00:00.000Z' },
    ];
    expect(sortActivityPreviews(items).map((i) => i.eventId)).toEqual([
      'paper_order:1',
      'paper_order:2',
      'paper_order:3',
    ]);
  });
});
