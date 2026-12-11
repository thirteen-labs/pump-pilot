import { describe, expect, it } from 'vitest';

import type { ActivityCategory, ActivityEvent } from '../../src/features/status/contracts';
import {
  ActivityCursorInvalidError,
  activityCursorMatchesTypes,
  decodeActivityCursor,
  effectiveActivityTypes,
  encodeActivityCursor,
  mergeActivityEvents,
} from '../../src/server/status/activity-feed';

function event(overrides: Partial<ActivityEvent>): ActivityEvent {
  return {
    id: 'paper_order:1',
    category: 'execution',
    type: 'Paper buy',
    label: 'EXMPL',
    status: 'Filled',
    occurredAt: '2026-12-11T10:00:00.000Z',
    amountLamports: '-100',
    mint: 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump',
    details: [],
    ...overrides,
  };
}

describe('mergeActivityEvents', () => {
  it('orders newest first, then category, then id, and honors the limit', () => {
    const older = event({ id: 'paper_order:old', occurredAt: '2026-12-11T09:00:00.000Z' });
    const cashNewer = event({
      id: 'paper_cash:k1',
      category: 'cash',
      type: 'Cash deposit',
      occurredAt: '2026-12-11T11:00:00.000Z',
    });
    const execB = event({ id: 'paper_order:b' });
    const execA = event({ id: 'paper_order:a' });
    const cashSameTime = event({
      id: 'paper_cash:k0',
      category: 'cash',
      type: 'Cash deposit',
    });

    const merged = mergeActivityEvents([older, execB, cashNewer, execA, cashSameTime], 10);
    expect(merged.map((e) => e.id)).toEqual([
      'paper_cash:k1',
      'paper_cash:k0',
      'paper_order:a',
      'paper_order:b',
      'paper_order:old',
    ]);
    expect(mergeActivityEvents([older, cashNewer], 1).map((e) => e.id)).toEqual([
      'paper_cash:k1',
    ]);
  });
});

describe('activity cursor', () => {
  it('round-trips the filter and per-source marks', () => {
    const state = {
      types: ['cash', 'execution'] as ActivityCategory[],
      execution: { occurredAt: '2026-12-11T10:00:00.000Z', id: 'abc' },
      cash: null,
    };
    const decoded = decodeActivityCursor(encodeActivityCursor(state));
    expect(decoded.types).toEqual(['cash', 'execution']);
    expect(decoded.execution).toEqual(state.execution);
    expect(decoded.cash).toBeNull();
  });

  it('rejects garbage and unknown categories', () => {
    expect(() => decodeActivityCursor('not-a-cursor')).toThrow(ActivityCursorInvalidError);
    const badTypes = Buffer.from(
      JSON.stringify({ types: ['nope'], execution: null, cash: null }),
    ).toString('base64url');
    expect(() => decodeActivityCursor(badTypes)).toThrow(ActivityCursorInvalidError);
    const badMark = Buffer.from(
      JSON.stringify({ types: ['cash'], execution: { occurredAt: 'x', id: 'y' }, cash: null }),
    ).toString('base64url');
    expect(() => decodeActivityCursor(badMark)).toThrow(ActivityCursorInvalidError);
  });

  it('matches only the exact requested filter, order-insensitively', () => {
    const state = {
      types: ['execution', 'cash'] as ActivityCategory[],
      execution: null,
      cash: null,
    };
    expect(activityCursorMatchesTypes(state, ['cash', 'execution'])).toBe(true);
    expect(activityCursorMatchesTypes(state, ['cash'])).toBe(false);
    expect(activityCursorMatchesTypes(state, [])).toBe(false);
  });
});

describe('effectiveActivityTypes', () => {
  it('intersects the request with the available sources, sorted and deduped', () => {
    expect(effectiveActivityTypes()).toEqual(['cash', 'execution']);
    expect(effectiveActivityTypes(['execution', 'signal', 'execution'])).toEqual(['execution']);
    expect(effectiveActivityTypes(['signal'])).toEqual([]);
  });
});
