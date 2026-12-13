import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Refresh, RefreshCircle, Search } from 'iconoir-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianText } from '@/components/obsidian-text';
import { MaxContentWidth, type AppPalette } from '@/constants/theme';
import { fetchMarketToken, fetchMarketTokensByCreator } from '@/features/market/api';
import type { MarketToken } from '@/features/market/contracts';
import { fetchTokenPrice, type TokenPrice } from '@/features/market/price';
import { getTokenSignals, signalKindLabel } from '@/features/market/scoring';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';
import { ApiError, isOfflineError } from '@/services/data-api';
import { TOKEN_QUERY_KEY } from '@/services/query-client';

export default function TokenDetailScreen() {
  const { mintAddress } = useLocalSearchParams<{ mintAddress?: string }>();
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const mint = typeof mintAddress === 'string' ? mintAddress.trim() : '';
  const query = useQuery<MarketToken, ApiError>({
    queryKey: [TOKEN_QUERY_KEY, mint],
    queryFn: ({ signal }) => fetchMarketToken(mint, { signal }),
    enabled: mint.length > 0,
    retry: false,
  });
  const priceQuery = useQuery<TokenPrice, ApiError>({
    queryKey: ['token-price', mint],
    queryFn: ({ signal }) => fetchTokenPrice(mint, signal),
    enabled: mint.length > 0,
    retry: false,
  });
  const creatorQuery = useQuery({
    queryKey: ['creator-tokens', query.data?.creator],
    queryFn: ({ signal }) =>
      fetchMarketTokensByCreator(query.data?.creator ?? '', { limit: 100, signal }),
    enabled: Boolean(query.data?.creator),
    retry: false,
  });

  if (mint.length === 0) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="Open this page after selecting a token in Discover."
          icon={<Search color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />}
          title="No token selected."
        />
        <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
      </ObsidianScreen>
    );
  }

  if (query.isLoading) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="Checking the market record for this token."
          icon={<ActivityIndicator color={palette.colors.accent} />}
          title="Loading token details"
        />
      </ObsidianScreen>
    );
  }

  if (query.error && !query.data) {
    const offline = isOfflineError(query.error);
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description={query.error.message}
          icon={<RefreshCircle color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />}
          title={offline ? 'You are offline' : 'Token details are unavailable'}
        />
        <RetryButton busy={query.isFetching} label="Try again" onPress={() => void query.refetch()} />
        <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
      </ObsidianScreen>
    );
  }

  if (!query.data) return null;

  const token = query.data;
  const offline = isOfflineError(query.error);
  const stale = query.isStale || query.error !== null;
  const status = offline
    ? 'Offline, showing saved details'
    : stale
      ? 'These details may be out of date'
      : query.isFetching
        ? 'Syncing details'
        : 'Details are up to date';
  const error = query.error instanceof Error ? query.error.message : null;

  return (
    <ObsidianScreen>
      <View style={styles.frame}>
        <ObsidianSurface emphasized>
          <ObsidianText variant="muted">PUMP.FUN TOKEN</ObsidianText>
          <ObsidianText accessibilityRole="header" variant="heading">{token.name}</ObsidianText>
          <ObsidianText variant="label">${token.symbol}</ObsidianText>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, stale && styles.staleDot]} />
            <ObsidianText variant="supporting">{status}</ObsidianText>
          </View>
          <Pressable
            accessibilityLabel="Refresh token details"
            accessibilityRole="button"
            disabled={query.isFetching}
            onPress={() => void query.refetch()}
            style={({ pressed }) => [styles.refreshRow, pressed && styles.pressed, query.isFetching && styles.disabled]}
          >
            {query.isFetching ? (
              <ActivityIndicator color={palette.colors.accent} size="small" />
            ) : (
              <Refresh color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />
            )}
            <ObsidianText variant="label">Refresh</ObsidianText>
          </Pressable>
        </ObsidianSurface>

        {error ? (
          <ObsidianSurface>
            <ObsidianText accessibilityRole="alert" variant="supporting">{error}</ObsidianText>
            <RetryButton busy={query.isFetching} label="Try again" onPress={() => void query.refetch()} />
          </ObsidianSurface>
        ) : null}

        <DiscoverySignals
          creatorDiscoveredCount={
            creatorQuery.data?.totalCount ?? creatorQuery.data?.tokens.length
          }
          token={token}
        />

        <PriceSurface
          error={priceQuery.error}
          isLoading={priceQuery.isLoading}
          price={priceQuery.data}
        />

        <CreatorTokens
          currentMint={token.mint}
          error={creatorQuery.error}
          tokens={creatorQuery.data?.tokens}
        />

        <ObsidianSurface>
          <DetailRow label="Mint address" value={token.mint} />
          <DetailRow label="Creator" value={token.creator} />
          {token.bondingCurve ? (
            <DetailRow label="Bonding curve" value={token.bondingCurve} />
          ) : null}
          <DetailRow label="Discovered" value={formatDate(token.firstSeenAt)} />
          <DetailRow label="Launch slot" value={token.firstSeenSlot.toLocaleString()} />
          <DetailRow label="Created at (seconds)" value={token.createdAtSeconds} />
        </ObsidianSurface>
      </View>
      <ObsidianActionLink
        href={{ pathname: '/paper-preview', params: { mintAddress: token.mint } }}
        label="Preview paper trade"
      />
      <ObsidianActionLink
        href={{ pathname: '/live-trade', params: { mintAddress: token.mint } }}
        label="Trade live"
      />
      <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
    </ObsidianScreen>
  );
}

function DiscoverySignals({
  token,
  creatorDiscoveredCount,
}: {
  token: MarketToken;
  creatorDiscoveredCount?: number;
}) {
  const styles = usePaletteStyles(createStyles);
  const [nowMs] = useState(() => Date.now());
  const evaluation = getTokenSignals(token, nowMs, creatorDiscoveredCount);

  return (
    <ObsidianSurface>
      <ObsidianText accessibilityRole="header" variant="label">
        Discovery signals
      </ObsidianText>
      <View style={styles.signalList}>
        {evaluation.signals.map((signal) => (
          <View key={signal.id} style={styles.signalRow}>
            <View style={styles.signalText}>
              <ObsidianText variant="label">{signal.label}</ObsidianText>
              <ObsidianText variant="muted">{signal.detail}</ObsidianText>
            </View>
            <ObsidianText variant="label">{signalKindLabel(signal.kind)}</ObsidianText>
          </View>
        ))}
      </View>
      <ObsidianText variant="muted">{evaluation.summary}</ObsidianText>
    </ObsidianSurface>
  );
}

function PriceSurface({
  price,
  isLoading,
  error,
}: {
  price?: TokenPrice;
  isLoading: boolean;
  error: ApiError | null;
}) {
  const styles = usePaletteStyles(createStyles);

  return (
    <ObsidianSurface>
      <ObsidianText accessibilityRole="header" variant="label">
        Spot price
      </ObsidianText>
      {isLoading && !price ? (
        <ObsidianText variant="supporting">Reading bonding-curve reserves…</ObsidianText>
      ) : error && !price ? (
        <ObsidianText variant="supporting">
          Price is unavailable right now. {error.message}
        </ObsidianText>
      ) : price && price.status === 'fresh' && price.spotSolPerToken ? (
        <>
          <ObsidianText accessibilityLiveRegion="polite" variant="heading">
            {price.spotSolPerToken} SOL
          </ObsidianText>
          <ObsidianText variant="muted">
            Per token, from bonding-curve reserves at {formatDate(price.observedAt)}. A spot
            estimate — not a guaranteed exit price.
          </ObsidianText>
        </>
      ) : price && price.status === 'completed' ? (
        <>
          <ObsidianText accessibilityLiveRegion="polite" variant="heading">
            Graduated
          </ObsidianText>
          <ObsidianText variant="muted">
            This token has completed its bonding curve and migrated off it (checked{' '}
            {formatDate(price.observedAt)}), so a bonding-curve spot price no longer applies.
          </ObsidianText>
        </>
      ) : (
        <ObsidianText variant="supporting">
          No spot price is available for this token yet.
        </ObsidianText>
      )}
      {error && price ? (
        <ObsidianText style={styles.signalText} variant="muted">
          Refresh failed — showing the last checked price.
        </ObsidianText>
      ) : null}
    </ObsidianSurface>
  );
}

function CreatorTokens({
  tokens,
  currentMint,
  error,
}: {
  tokens?: MarketToken[];
  currentMint: string;
  error: unknown;
}) {
  const router = useRouter();
  const styles = usePaletteStyles(createStyles);
  const others = tokens?.filter((t) => t.mint !== currentMint) ?? [];

  return (
    <ObsidianSurface>
      <ObsidianText accessibilityRole="header" variant="label">
        More from this creator
      </ObsidianText>
      {error && !tokens ? (
        <ObsidianText variant="supporting">
          Creator history could not be loaded.
        </ObsidianText>
      ) : others.length === 0 ? (
        <ObsidianText variant="supporting">
          No other tokens by this creator in the discovered set yet.
        </ObsidianText>
      ) : (
        <View style={styles.signalList}>
          {others.map((other) => (
            <Pressable
              accessibilityLabel={`Open ${other.name} details`}
              accessibilityRole="link"
              key={other.mint}
              onPress={() =>
                router.push({
                  pathname: '/token-detail',
                  params: { mintAddress: other.mint },
                })
              }
              style={({ pressed }) => [styles.signalRow, pressed && styles.pressed]}
            >
              <View style={styles.signalText}>
                <ObsidianText variant="label">{other.name}</ObsidianText>
                <ObsidianText variant="muted">
                  ${other.symbol} · discovered {formatDate(other.firstSeenAt)}
                </ObsidianText>
              </View>
              <ObsidianText variant="label">Open</ObsidianText>
            </Pressable>
          ))}
        </View>
      )}
    </ObsidianSurface>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={styles.detailRow}>
      <ObsidianText variant="muted">{label}</ObsidianText>
      <ObsidianText selectable variant="supporting">{value}</ObsidianText>
    </View>
  );
}

function RetryButton({ busy, label, onPress }: { busy: boolean; label: string; onPress: () => void }) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.retryButton, pressed && styles.pressed, busy && styles.disabled]}
    >
      <RefreshCircle color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />
      <ObsidianText variant="label">{busy ? 'Retrying' : label}</ObsidianText>
    </Pressable>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    frame: {
      alignSelf: 'center',
      gap: palette.spacing.card,
      maxWidth: MaxContentWidth,
      width: '100%',
    },
    statusRow: { alignItems: 'center', flexDirection: 'row', gap: palette.spacing.small, marginTop: palette.spacing.medium },
    statusDot: { backgroundColor: palette.colors.lime, borderRadius: palette.radius.status, height: 8, width: 8 },
    staleDot: { backgroundColor: palette.colors.textMuted },
    refreshRow: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: palette.spacing.small, marginTop: palette.spacing.medium, minHeight: palette.spacing.touchTarget },
    retryButton: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: palette.spacing.small, minHeight: palette.spacing.touchTarget },
    detailRow: { gap: palette.spacing.small / 2, paddingVertical: palette.spacing.small },
    signalList: { alignSelf: 'stretch', gap: palette.spacing.small },
    signalRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: palette.spacing.small, justifyContent: 'space-between' },
    signalText: { flex: 1, gap: palette.spacing.small / 2 },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.6 },
  });
}
