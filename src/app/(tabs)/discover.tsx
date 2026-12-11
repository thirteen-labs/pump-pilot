import type { FlashListRef } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { Clock, Refresh, RefreshCircle, Search, SortDown } from 'iconoir-react-native';
import { useMemo, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianList } from '@/components/obsidian-list';
import { ObsidianScreenHeading } from '@/components/obsidian-screen-heading';
import { ObsidianText } from '@/components/obsidian-text';
import { MaxContentWidth, TabBarHeight, type AppPalette } from '@/constants/theme';
import type { MarketToken } from '@/features/market/contracts';
import type { TimeFilter } from '@/features/market/feed-filter-store';
import { useAppearance } from '@/features/settings/appearance-provider';
import { useMarketTokens } from '@/hooks/useMarketTokens';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

const TIME_FILTERS: { label: string; value: TimeFilter }[] = [
  { label: 'All time', value: 'all' },
  { label: 'Last hour', value: 'hour' },
  { label: '24 hours', value: 'day' },
];

export default function DiscoverScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const router = useRouter();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const {
    items,
    filteredItems,
    searchTerm,
    setSearchTerm,
    timeFilter,
    setTimeFilter,
    sort,
    setSort,
    hasMore,
    loading,
    refreshing,
    loadingMore,
    error,
    errorKind,
    offline,
    stale,
    syncing,
    lastUpdatedAt,
    now,
    refresh,
    loadMore,
  } = useMarketTokens();
  const listRef = useRef<FlashListRef<MarketToken>>(null);
  const scrollOffsetRef = useRef(0);
  const updatedLabel = lastUpdatedAt === null ? null : formatUpdatedAt(lastUpdatedAt, now);
  const statusLabel = offline
    ? 'Offline, showing saved tokens'
    : stale
      ? updatedLabel ? `Saved feed from ${updatedLabel}` : 'Saved feed'
      : syncing
        ? 'Syncing the feed'
        : updatedLabel
          ? `Feed checked ${updatedLabel}`
          : 'Connecting to the market feed';
  const hasActiveFilters = searchTerm.trim().length > 0 || timeFilter !== 'all';
  const stylesList = useMemo(() => createListStyles(palette, bottomInset), [palette, bottomInset]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
  };

  const handleRefresh = async () => {
    const priorOffset = scrollOffsetRef.current;
    await refresh();
    if (priorOffset > 100) {
      // Let the merged page render, then put the list back where it was.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          listRef.current?.scrollToOffset({ offset: priorOffset, animated: false });
        });
      });
    }
  };

  const toggleSort = () => setSort(sort === 'newest' ? 'oldest' : 'newest');
  const openToken = (mint: string) =>
    router.push(`/token-detail?mintAddress=${encodeURIComponent(mint)}` as never);

  return (
    <View style={styles.screen}>
      <ObsidianList
        ref={listRef}
        style={styles.listFrame}
        contentContainerStyle={stylesList.content}
        contentInsetAdjustmentBehavior="automatic"
        maintainVisibleContentPosition={{}}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        data={filteredItems}
        keyExtractor={(item) => item.mint}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <ObsidianSurface emphasized>
              <View style={styles.heroTopRow}>
                <View style={styles.heroIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Search color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />
                </View>
                <View style={styles.heroCopy}>
                  <ObsidianText variant="muted">PUMP PILOT  /  MARKET SCANNER</ObsidianText>
                  <ObsidianScreenHeading title="Discover tokens" description="Fresh Pump.fun launches, recorded by the market feed." />
                </View>
              </View>
              <View style={styles.feedStatus}>
                <View style={[styles.liveDot, stale && styles.staleDot]} />
                <ObsidianText variant="supporting">{statusLabel}</ObsidianText>
                <Pressable
                  accessibilityLabel="Refresh token feed"
                  accessibilityRole="button"
                  disabled={refreshing || loading}
                  onPress={() => void handleRefresh()}
                  style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed, (refreshing || loading) && styles.disabled]}
                >
                  {refreshing || loading ? (
                    <ActivityIndicator color={palette.colors.accent} size="small" />
                  ) : (
                    <Refresh color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />
                  )}
                  <ObsidianText variant="label">Refresh</ObsidianText>
                </Pressable>
              </View>
            </ObsidianSurface>

            {error && items.length > 0 ? (
              <View accessibilityRole="alert" style={styles.staleNotice}>
                <ObsidianText variant="label">
                  {offline ? 'Offline, showing the last loaded feed' : 'Showing stale market data'}
                </ObsidianText>
                <ObsidianText variant="supporting">{error}</ObsidianText>
                <Pressable accessibilityRole="button" onPress={() => void handleRefresh()} style={styles.retryButton}>
                  <ObsidianText variant="label">Try refresh again</ObsidianText>
                </Pressable>
              </View>
            ) : null}

            <ObsidianSurface>
              <View style={styles.searchBox}>
                <Search color={palette.colors.textMuted} height={palette.spacing.icon} width={palette.spacing.icon} />
                <TextInput
                  accessibilityLabel="Search tokens by name, symbol, or mint address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={setSearchTerm}
                  placeholder="Search name, ticker, or mint"
                  placeholderTextColor={palette.colors.textMuted}
                  returnKeyType="search"
                  selectionColor={palette.colors.accent}
                  style={styles.searchInput}
                  value={searchTerm}
                />
                {searchTerm.length > 0 ? (
                  <Pressable accessibilityLabel="Clear search" accessibilityRole="button" onPress={() => setSearchTerm('')} style={styles.clearButton}>
                    <ObsidianText variant="muted">Clear</ObsidianText>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.filterHeading}>
                <ObsidianText variant="label">DISCOVERED</ObsidianText>
                <View accessibilityLiveRegion="polite" style={styles.resultCount}>
                  <ObsidianText variant="muted">{filteredItems.length} shown</ObsidianText>
                  {items.length !== filteredItems.length ? <ObsidianText variant="muted">of {items.length} loaded</ObsidianText> : null}
                </View>
              </View>
              <View style={styles.filterRow}>
                {TIME_FILTERS.map((filter) => (
                  <FilterChip
                    key={filter.value}
                    label={filter.label}
                    onPress={() => setTimeFilter(filter.value)}
                    selected={timeFilter === filter.value}
                  />
                ))}
              </View>
              <Pressable
                accessibilityLabel={`Sort by ${sort === 'newest' ? 'oldest' : 'newest'} first`}
                accessibilityHint="Changes the order of the loaded tokens by discovery time."
                accessibilityRole="button"
                onPress={toggleSort}
                style={({ pressed }) => [styles.sortRow, pressed && styles.pressed]}
              >
                <SortDown color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />
                <ObsidianText variant="supporting">Sorted by</ObsidianText>
                <ObsidianText variant="label">{sort === 'newest' ? 'Newest first' : 'Oldest first'}</ObsidianText>
              </Pressable>
            </ObsidianSurface>

            <View style={styles.sectionHeading}>
              <View style={styles.sectionCopy}>
                <ObsidianText accessibilityRole="header" variant="heading">Recent launches</ObsidianText>
                <ObsidianText variant="supporting">Browse the newest tokens in the feed.</ObsidianText>
              </View>
              <ObsidianText variant="muted">{hasMore ? 'MORE BELOW' : 'UP TO DATE'}</ObsidianText>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <EmptyStateCard
              description="Connecting to the market feed. New token records will appear here when available."
              icon={<ActivityIndicator color={palette.colors.accent} />}
              title="Loading discoveries"
            />
          ) : error && items.length === 0 ? (
            <ErrorState message={error} onRetry={() => void handleRefresh()} />
          ) : (
            <NoResultsState
              hasActiveFilters={hasActiveFilters}
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={() => void loadMore()}
            />
          )
        }
        renderItem={({ item }) => <TokenCard token={item} onPress={() => openToken(item.mint)} />}
        ItemSeparatorComponent={() => <View style={stylesList.separator} />}
        onEndReached={() => {
          if (filteredItems.length > 0 && hasMore && !loadingMore && !loading && errorKind !== 'loadMore') {
            void loadMore();
          }
        }}
        onEndReachedThreshold={0.5}
        onRefresh={() => void handleRefresh()}
        refreshing={refreshing}
        ListFooterComponent={
          <ListFooter
            error={errorKind === 'loadMore' ? error : null}
            hasMore={hasMore}
            loading={loadingMore}
            onRetry={() => void loadMore()}
          />
        }
      />
    </View>
  );
}

function NoResultsState({
  hasActiveFilters,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  hasActiveFilters: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  return (
    <ObsidianSurface>
      <View style={styles.heroIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Clock color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />
      </View>
      <ObsidianText accessibilityRole="header" variant="heading">
        {hasActiveFilters ? 'No matching tokens' : 'No tokens in the feed yet'}
      </ObsidianText>
      <ObsidianText variant="supporting">
        {hasActiveFilters
          ? 'Try a wider time range or a different search.'
          : 'Pull down to check again when new token records are expected.'}
      </ObsidianText>
      {hasMore && hasActiveFilters ? (
        <Pressable
          accessibilityRole="button"
          disabled={loadingMore}
          onPress={onLoadMore}
          style={({ pressed }) => [styles.retryButton, pressed && styles.pressed, loadingMore && styles.disabled]}
        >
          {loadingMore ? <ActivityIndicator color={palette.colors.accent} size="small" /> : null}
          <ObsidianText variant="label">{loadingMore ? 'Loading older records' : 'Search older records'}</ObsidianText>
        </Pressable>
      ) : null}
    </ObsidianSurface>
  );
}

function FilterChip({ label, onPress, selected }: { label: string; onPress: () => void; selected: boolean }) {
  const styles = usePaletteStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed }) => [styles.filterChip, selected && styles.filterChipSelected, pressed && styles.pressed]}
    >
      <ObsidianText variant={selected ? 'label' : 'supporting'} style={selected ? styles.selectedChipText : undefined}>
        {label}
      </ObsidianText>
    </Pressable>
  );
}

function TokenCard({ token, onPress }: { token: MarketToken; onPress: () => void }) {
  const styles = usePaletteStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={`Open details for ${token.name}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <ObsidianSurface>
        <View style={styles.tokenTopRow}>
        <View style={styles.tokenIdentity}>
          <View style={styles.tokenMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <ObsidianText variant="label">{token.symbol.slice(0, 1).toUpperCase()}</ObsidianText>
          </View>
          <View style={styles.tokenNameBlock}>
            <ObsidianText accessibilityRole="header" variant="label">{token.name}</ObsidianText>
            <ObsidianText variant="muted">${token.symbol}</ObsidianText>
          </View>
        </View>
        <ObsidianText variant="muted">PUMP.FUN</ObsidianText>
      </View>
      <View style={styles.tokenDivider} />
      <View style={styles.tokenMetaRow}>
        <View style={styles.metaBlock}>
          <ObsidianText variant="muted">MINT ADDRESS</ObsidianText>
          <ObsidianText accessibilityLabel={`Mint address ${token.mint}`} selectable variant="supporting" style={styles.mintText}>{shortenAddress(token.mint)}</ObsidianText>
        </View>
        <View style={[styles.metaBlock, styles.discoveredBlock]}>
          <ObsidianText variant="muted">DISCOVERED</ObsidianText>
          <ObsidianText variant="supporting">{formatDate(token.firstSeenAt)}</ObsidianText>
        </View>
      </View>
      <View style={styles.tokenFooter}>
        <View style={styles.statusDot} />
        <ObsidianText variant="muted">Pump.fun launch</ObsidianText>
        <ObsidianText variant="muted">Slot {token.firstSeenSlot.toLocaleString()}</ObsidianText>
      </View>
      <View style={styles.decorativeAccent} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      </ObsidianSurface>
    </Pressable>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  return (
    <ObsidianSurface>
      <ObsidianText accessibilityRole="alert" variant="label">The market feed is unavailable</ObsidianText>
      <ObsidianText variant="supporting">{message}</ObsidianText>
      <Pressable accessibilityRole="button" onPress={onRetry} style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}>
        <RefreshCircle color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />
        <ObsidianText variant="label">Try again</ObsidianText>
      </Pressable>
    </ObsidianSurface>
  );
}

function ListFooter({ error, hasMore, loading, onRetry }: { error: string | null; hasMore: boolean; loading: boolean; onRetry: () => void }) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);

  if (loading) {
    return (
      <View accessibilityLiveRegion="polite" style={styles.footerStatus}>
        <ActivityIndicator color={palette.colors.accent} size="small" />
        <ObsidianText variant="supporting">Loading more launches</ObsidianText>
      </View>
    );
  }
  if (error) {
    return (
      <View style={styles.footerError}>
        <ObsidianText accessibilityRole="alert" variant="supporting">Could not load the next page.</ObsidianText>
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}>
          <ObsidianText variant="label">Retry</ObsidianText>
        </Pressable>
      </View>
    );
  }
  if (hasMore) {
    return <ObsidianText style={styles.footerHint} variant="muted">Scroll for more discoveries</ObsidianText>;
  }
  return <ObsidianText style={styles.footerHint} variant="muted">You’re viewing the latest available launches.</ObsidianText>;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function formatUpdatedAt(timestamp: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes === 1) return '1 minute ago';
  return `${minutes} minutes ago`;
}

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-6)}`;
}

function createListStyles(palette: AppPalette, bottomInset: number) {
  return StyleSheet.create({
    content: {
      flexGrow: 1,
      // Clear the floating tab bar and the home indicator, like ObsidianScreen.
      paddingBottom: TabBarHeight + bottomInset + palette.spacing.large,
      paddingHorizontal: palette.spacing.screen,
      paddingTop: palette.spacing.large,
    },
    separator: { height: palette.spacing.medium },
  });
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    screen: { backgroundColor: palette.colors.background, flex: 1 },
    listFrame: {
      alignSelf: 'center',
      flex: 1,
      maxWidth: MaxContentWidth,
      width: '100%',
    },
    listHeader: { gap: palette.spacing.section, marginBottom: palette.spacing.section },
    heroTopRow: { alignItems: 'flex-start', flexDirection: 'row', gap: palette.spacing.medium },
    heroIcon: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      height: palette.spacing.touchTarget,
      justifyContent: 'center',
      width: palette.spacing.touchTarget,
    },
    heroCopy: { flex: 1, gap: palette.spacing.medium },
    feedStatus: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: palette.spacing.small },
    liveDot: { backgroundColor: palette.colors.lime, borderRadius: palette.radius.status, height: 8, width: 8 },
    staleDot: { backgroundColor: palette.colors.textMuted },
    refreshButton: {
      alignItems: 'center',
      borderColor: palette.colors.border,
      borderRadius: palette.radius.status,
      borderWidth: 1,
      flexDirection: 'row',
      gap: palette.spacing.small,
      justifyContent: 'center',
      marginLeft: 'auto',
      minHeight: palette.spacing.touchTarget,
      minWidth: palette.spacing.touchTarget * 2,
      paddingHorizontal: palette.spacing.medium,
    },
    searchBox: {
      alignItems: 'center',
      alignSelf: 'stretch',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: palette.spacing.small,
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
    },
    searchInput: {
      color: palette.colors.text,
      flex: 1,
      fontFamily: palette.fonts.regular,
      fontSize: palette.type.body,
      minHeight: palette.spacing.touchTarget,
    },
    clearButton: { justifyContent: 'center', minHeight: palette.spacing.touchTarget, paddingHorizontal: palette.spacing.small },
    filterHeading: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', marginTop: palette.spacing.medium },
    resultCount: { alignItems: 'center', flexDirection: 'row', gap: palette.spacing.small },
    filterRow: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: palette.spacing.small, marginTop: palette.spacing.small },
    filterChip: {
      alignItems: 'center',
      borderColor: palette.colors.border,
      borderRadius: palette.radius.status,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
    },
    filterChipSelected: { backgroundColor: palette.colors.selection, borderColor: palette.colors.accent },
    selectedChipText: { color: palette.colors.accent },
    sortRow: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row', gap: palette.spacing.small, marginTop: palette.spacing.small, minHeight: palette.spacing.touchTarget },
    sectionHeading: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', gap: palette.spacing.small, marginTop: palette.spacing.small },
    sectionCopy: { flexShrink: 1 },
    staleNotice: { backgroundColor: palette.colors.surfaceEmphasis, borderColor: palette.colors.border, borderRadius: palette.radius.card, borderWidth: 1, gap: palette.spacing.small, padding: palette.spacing.card },
    retryButton: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: palette.spacing.small, justifyContent: 'center', minHeight: palette.spacing.touchTarget, paddingHorizontal: palette.spacing.small },
    tokenTopRow: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' },
    tokenIdentity: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: palette.spacing.medium },
    tokenMark: { alignItems: 'center', backgroundColor: palette.colors.raised, borderColor: palette.colors.border, borderRadius: palette.radius.card, borderWidth: 1, height: palette.spacing.touchTarget, justifyContent: 'center', width: palette.spacing.touchTarget },
    tokenNameBlock: { flex: 1, gap: palette.spacing.small / 4 },
    tokenDivider: { alignSelf: 'stretch', backgroundColor: palette.colors.border, height: 1, marginVertical: palette.spacing.medium },
    tokenMetaRow: { alignSelf: 'stretch', flexDirection: 'row', gap: palette.spacing.medium },
    metaBlock: { flex: 1, gap: palette.spacing.small },
    discoveredBlock: { alignItems: 'flex-end' },
    mintText: { color: palette.colors.text, fontFamily: palette.fonts.regular },
    tokenFooter: { alignItems: 'center', alignSelf: 'stretch', borderTopColor: palette.colors.border, borderTopWidth: 1, flexDirection: 'row', gap: palette.spacing.small, marginTop: palette.spacing.medium, paddingTop: palette.spacing.medium },
    statusDot: { backgroundColor: palette.colors.accent, borderRadius: palette.radius.status, height: palette.spacing.small / 2, width: palette.spacing.small / 2 },
    decorativeAccent: { backgroundColor: palette.colors.accent, borderRadius: palette.radius.status, height: palette.spacing.small / 4, opacity: 0.4, position: 'absolute', right: palette.spacing.card, top: palette.spacing.card, width: palette.spacing.medium },
    footerStatus: { alignItems: 'center', flexDirection: 'row', gap: palette.spacing.small, justifyContent: 'center', paddingVertical: palette.spacing.large },
    footerError: { alignItems: 'center', gap: palette.spacing.small, paddingVertical: palette.spacing.large },
    footerHint: { paddingVertical: palette.spacing.large, textAlign: 'center' },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.6 },
  });
}
