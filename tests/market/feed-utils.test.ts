import { describe, expect, it } from 'vitest';

import type { MarketToken, MarketTokenPage } from '../../src/features/market/contracts';
import {
  dedupeTokens,
  filterTokens,
  isCurrentGeneration,
  mergeRefreshedData,
} from '../../src/features/market/feed-utils';

function token(mint: string, firstSeenAt: string, name = mint): MarketToken {
  return {
    mint,
    bondingCurve: null,
    name,
    symbol: name.slice(0, 4),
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
    firstSeenAt,
    firstSeenSlot: 1,
  };
}

function page(tokens: MarketToken[], nextCursor: string | null): MarketTokenPage {
  return { tokens, nextCursor };
}

describe('feed utilities', () => {
  it('deduplicates mints across loaded pages', () => {
    const result = dedupeTokens([
      token('mint-a', '2026-12-09T10:00:00.000Z'),
      token('mint-a', '2026-12-09T09:00:00.000Z'),
      token('mint-b', '2026-12-09T08:00:00.000Z'),
    ]);
    expect(result.map((item) => item.mint)).toEqual(['mint-a', 'mint-b']);
  });

  it('refreshes only page zero and keeps the other pages', () => {
    const old = {
      pages: [
        page([token('old-a', '2026-12-09T10:00:00.000Z')], 'cursor-1'),
        page([token('old-b', '2026-12-09T09:00:00.000Z')], 'cursor-2'),
      ],
      pageParams: [undefined, 'cursor-1'],
    };
    const fresh = page([token('new-a', '2026-12-09T11:00:00.000Z')], 'cursor-fresh');
    const result = mergeRefreshedData(old, fresh, 8);

    expect(result.pages).toHaveLength(2);
    expect(result.pages[0].tokens.map((item) => item.mint)).toEqual(['new-a', 'old-a']);
    expect(result.pages[1].tokens.map((item) => item.mint)).toEqual(['old-b']);
    expect(result.pages[1].nextCursor).toBe('cursor-2');
    expect(result.pageParams).toEqual([undefined, 'cursor-1']);
  });

  it('drops the oldest page without moving the tail cursor', () => {
    const old = {
      pages: [
        page([token('a', '2026-12-09T10:00:00.000Z')], 'cursor-1'),
        page([token('b', '2026-12-09T09:00:00.000Z')], 'cursor-2'),
        page([token('c', '2026-12-09T08:00:00.000Z')], 'cursor-3'),
      ],
      pageParams: [undefined, 'cursor-1', 'cursor-2'],
    };
    const fresh = page([token('new', '2026-12-09T11:00:00.000Z')], 'cursor-fresh');
    const result = mergeRefreshedData(old, fresh, 2);

    expect(result.pages).toHaveLength(2);
    expect(result.pages.map((entry) => entry.tokens[0].mint)).toEqual(['new', 'b']);
    expect(result.pages[1].nextCursor).toBe('cursor-2');
    expect(result.pageParams).toEqual([undefined, 'cursor-1']);
  });

  it('replaces a stale tail cursor during cursor recovery', () => {
    const old = {
      pages: [page([token('a', '2026-12-09T10:00:00.000Z')], 'stale-cursor')],
      pageParams: [undefined],
    };
    const fresh = page([token('new', '2026-12-09T11:00:00.000Z')], 'fresh-cursor');
    const result = mergeRefreshedData(old, fresh, 8, true);
    expect(result.pages[result.pages.length - 1].nextCursor).toBe('fresh-cursor');
  });

  it('applies search and time filters only to loaded items', () => {
    const items = [
      token('mint-a', '2026-12-09T11:30:00.000Z', 'Alpha'),
      token('mint-b', '2026-12-09T08:00:00.000Z', 'Beta'),
    ];
    const now = Date.parse('2026-12-09T12:00:00.000Z');
    expect(filterTokens(items, { searchTerm: 'alp', timeFilter: 'all', sort: 'newest', now })).toHaveLength(1);
    expect(filterTokens(items, { searchTerm: '', timeFilter: 'hour', sort: 'newest', now })).toHaveLength(1);
    expect(filterTokens(items, { searchTerm: '', timeFilter: 'day', sort: 'oldest', now }).map((item) => item.mint)).toEqual(['mint-b', 'mint-a']);
  });

  it('blocks a result made under an older generation', () => {
    expect(isCurrentGeneration(3, 3)).toBe(true);
    expect(isCurrentGeneration(4, 3)).toBe(false);
  });
});
