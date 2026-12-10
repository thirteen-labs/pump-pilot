import { describe, expect, it } from 'vitest';

import type { MarketToken } from '../../src/features/market/contracts';
import { getTokenSignals } from '../../src/features/market/scoring';

const NOW = Date.parse('2026-12-10T12:00:00.000Z');

function token(overrides: Partial<MarketToken> = {}): MarketToken {
  return {
    mint: 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump',
    bondingCurve: null,
    name: 'Example Token',
    symbol: 'EXMPL',
    creator: 'CreatorAddress1111111111111111111111111',
    metadataUri: 'https://example.com/metadata.json',
    createdAtSeconds: '1794400000',
    firstSeenAt: '2026-12-10T10:00:00.000Z',
    firstSeenSlot: 12345,
    ...overrides,
  };
}

function signal(id: string, overrides: Partial<MarketToken> = {}) {
  return getTokenSignals(token(overrides), NOW).signals.find((s) => s.id === id);
}

describe('getTokenSignals', () => {
  it('reports present signals for a complete, older record', () => {
    const evaluation = getTokenSignals(token(), NOW);
    expect(evaluation.hardRejections).toEqual([]);
    expect(signal('metadata')).toMatchObject({ kind: 'present' });
    expect(signal('name')).toMatchObject({ kind: 'present' });
    expect(signal('symbol')).toMatchObject({ kind: 'present' });
    expect(signal('age')).toMatchObject({ kind: 'present' });
    expect(evaluation.summary).toContain('not a safety score');
  });

  it('reports untracked data as unknown when no history query ran', () => {
    expect(signal('creator-history')).toMatchObject({ kind: 'unknown' });
    expect(signal('liquidity-holders')).toMatchObject({ kind: 'unknown' });
  });

  it('reports creator history from the discovered-set count when provided', () => {
    const only = getTokenSignals(token(), NOW, 1).signals.find(
      (s) => s.id === 'creator-history',
    );
    expect(only).toMatchObject({ kind: 'present' });
    expect(only?.detail).toContain('only token');

    const many = getTokenSignals(token(), NOW, 7).signals.find(
      (s) => s.id === 'creator-history',
    );
    expect(many).toMatchObject({ kind: 'present' });
    expect(many?.detail).toContain('7 tokens by this creator');
  });

  it('flags non-HTTPS and missing metadata', () => {
    expect(signal('metadata', { metadataUri: 'http://example.com/m.json' })).toMatchObject({
      kind: 'caution',
    });
    expect(signal('metadata', { metadataUri: '' })).toMatchObject({ kind: 'missing' });
  });

  it('flags brand-new discoveries and unusual symbols as caution', () => {
    expect(signal('age', { firstSeenAt: '2026-12-10T11:59:00.000Z' })).toMatchObject({
      kind: 'caution',
    });
    expect(signal('age', { firstSeenAt: 'not-a-date' })).toMatchObject({ kind: 'unknown' });
    expect(signal('symbol', { symbol: 'THIS-IS-WAY-TOO-LONG!' })).toMatchObject({
      kind: 'caution',
    });
    expect(signal('symbol', { symbol: '' })).toMatchObject({ kind: 'missing' });
  });

  it('counts kinds in the summary', () => {
    const evaluation = getTokenSignals(
      token({ metadataUri: '', firstSeenAt: '2026-12-10T11:59:30.000Z' }),
      NOW,
    );
    expect(evaluation.summary).toContain('1 missing');
    expect(evaluation.summary).toContain('1 caution');
    expect(evaluation.summary).toContain('2 unknown');
  });
});
