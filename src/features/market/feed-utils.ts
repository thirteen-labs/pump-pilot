import type { InfiniteData } from '@tanstack/react-query';

import type { MarketToken, MarketTokenPage } from './contracts';
import type { SortOption, TimeFilter } from './feed-filter-store';

export const SEARCH_DEBOUNCE_MS = 200;

export interface FeedFilters {
  searchTerm: string;
  timeFilter: TimeFilter;
  sort: SortOption;
  now: number;
}

export function matchesSearch(token: MarketToken, searchTerm: string): boolean {
  const term = searchTerm.trim().toLowerCase();
  return (
    !term ||
    token.name.toLowerCase().includes(term) ||
    token.symbol.toLowerCase().includes(term) ||
    token.mint.toLowerCase().includes(term)
  );
}

export function isInTimeWindow(token: MarketToken, filter: TimeFilter, now: number): boolean {
  if (filter === 'all') return true;
  const windowMs = filter === 'hour' ? 60 * 60 * 1_000 : 24 * 60 * 60 * 1_000;
  const firstSeenAt = Date.parse(token.firstSeenAt);
  return Number.isFinite(firstSeenAt) && firstSeenAt >= now - windowMs;
}

export function sortByDiscoveryTime(items: MarketToken[], sort: SortOption): MarketToken[] {
  return [...items].sort((left, right) => {
    const difference = Date.parse(left.firstSeenAt) - Date.parse(right.firstSeenAt);
    const tieBreak = left.mint.localeCompare(right.mint);
    return sort === 'newest' ? -difference || -tieBreak : difference || tieBreak;
  });
}

export function filterTokens(items: MarketToken[], filters: FeedFilters): MarketToken[] {
  const matching = items.filter(
    (token) => matchesSearch(token, filters.searchTerm) && isInTimeWindow(token, filters.timeFilter, filters.now),
  );
  return sortByDiscoveryTime(matching, filters.sort);
}

export function dedupeTokens(tokens: MarketToken[]): MarketToken[] {
  const seen = new Set<string>();
  return tokens.filter((token) => {
    if (seen.has(token.mint)) return false;
    seen.add(token.mint);
    return true;
  });
}

// A refresh replaces only page zero. New mints are merged in, duplicates are
// dropped, and the oldest pages fall off the front so the tail cursor holds.
export function mergeRefreshedData(
  old: InfiniteData<MarketTokenPage> | undefined,
  fresh: MarketTokenPage,
  maxPages: number,
  resetTailCursor = false,
): InfiniteData<MarketTokenPage> {
  if (!old) return { pages: [fresh], pageParams: [undefined] };

  const firstTokens = dedupeTokens([...fresh.tokens, ...(old.pages[0]?.tokens ?? [])]);
  const first: MarketTokenPage = { ...fresh, tokens: firstTokens };
  const seen = new Set(firstTokens.map((token) => token.mint));
  const rest = old.pages.slice(1).map((page) => ({
    ...page,
    tokens: page.tokens.filter((token) => !seen.has(token.mint)),
  }));

  const pages = [first, ...rest].slice(0, maxPages);
  if (resetTailCursor && pages.length > 0) {
    const lastIndex = pages.length - 1;
    pages[lastIndex] = { ...pages[lastIndex], nextCursor: fresh.nextCursor };
  }
  const pageParams = old.pageParams.slice(0, pages.length);
  while (pageParams.length < pages.length) pageParams.push(undefined);

  return { pages, pageParams };
}

// A result made under an older generation must not be applied after a refresh
// or a cursor reset has moved the feed forward.
export function isCurrentGeneration(current: number, captured: number): boolean {
  return current === captured;
}
