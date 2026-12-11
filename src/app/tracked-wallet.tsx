import { Clock, Coins } from 'iconoir-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { formatAtomicAmount } from '@/features/portfolio/paper-ledger';
import {
  formatLamportsToSol,
  formatSolAmount,
  shortAddressLabel,
} from '@/features/portfolio/wallet';
import type {
  TrackedSyncState,
  TrackedWalletTrade,
} from '@/features/tracked-wallet/contracts';
import { trackedApiErrorMessage } from '@/features/tracked-wallet/server-client';
import { useTrackedWalletDetail } from '@/features/tracked-wallet/use-tracked-wallets';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

function syncStateLabel(state: TrackedSyncState): string {
  switch (state) {
    case 'queued':
      return 'Sync queued';
    case 'running':
      return 'Syncing wallet…';
    case 'ready':
      return 'Wallet synced';
    case 'incomplete':
      return 'Sync incomplete';
    case 'failed':
      return 'Sync failed';
  }
}

function basisLabel(status: string): string {
  switch (status) {
    case 'known':
      return 'Cost basis known';
    case 'partial':
      return 'Cost basis partially known';
    default:
      return 'Cost basis unknown';
  }
}

function formatHold(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${totalSeconds}s`;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

const TRADE_LABELS: Record<TrackedWalletTrade['activityType'], string> = {
  buy: 'Buy',
  sell: 'Sell',
  transfer_in: 'Received',
  transfer_out: 'Sent',
  network_fee: 'Network fee',
  unknown: 'Activity',
};

export default function TrackedWalletScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = typeof params.id === 'string' && params.id.length > 0 ? params.id : null;
  const detail = useTrackedWalletDetail(id);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const entry = detail.entry;
  const syncing = entry?.syncState === 'queued' || entry?.syncState === 'running';

  const handleSync = useCallback(async () => {
    setBusy(true);
    setActionError(null);
    try {
      await detail.requestSync();
    } catch (error) {
      setActionError(trackedApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }, [detail]);

  const handleRemove = useCallback(async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await detail.removeWallet();
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)/portfolio');
    } catch (error) {
      setActionError(trackedApiErrorMessage(error));
      setConfirmRemove(false);
    } finally {
      setBusy(false);
    }
  }, [confirmRemove, detail, router]);

  if (!id) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="This tracked wallet link is incomplete. Open the wallet from your portfolio watch list."
          icon={<Coins color={palette.colors.textMuted} height={palette.spacing.icon} width={palette.spacing.icon} />}
          title="Tracked wallet not found"
        />
      </ObsidianScreen>
    );
  }

  if (!detail.signedIn) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="Sign in to view tracked wallets and their saved trade history."
          icon={<Coins color={palette.colors.textMuted} height={palette.spacing.icon} width={palette.spacing.icon} />}
          title="Sign in required"
        />
      </ObsidianScreen>
    );
  }

  if (detail.entryError && !entry) {
    return (
      <ObsidianScreen>
        <ObsidianSurface>
          <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
            This tracked wallet could not be loaded. {trackedApiErrorMessage(detail.entryError)}
          </ObsidianText>
          <Pressable
            accessibilityLabel="Retry loading tracked wallet"
            accessibilityRole="button"
            onPress={detail.refresh}
            style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
          >
            <ObsidianText variant="label">Retry</ObsidianText>
          </Pressable>
        </ObsidianSurface>
      </ObsidianScreen>
    );
  }

  if (!entry) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="Loading this tracked wallet and its metrics."
          icon={<ActivityIndicator color={palette.colors.accent} />}
          title="Loading tracked wallet"
        />
      </ObsidianScreen>
    );
  }

  const metrics = entry.metrics;
  const closedRounds = metrics.winCount + metrics.lossCount;
  const winRate =
    closedRounds > 0 ? `${Math.round((metrics.winCount / closedRounds) * 100)}%` : 'Unknown';

  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label={syncStateLabel(entry.syncState)} />
          <ObsidianStatusLabel
            label={metrics.eligible ? 'Eligible' : 'Not eligible yet'}
            tone="secondary"
          />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          {entry.label ?? shortAddressLabel(entry.walletAddress)}
        </ObsidianText>
        <ObsidianText selectable variant="bodySecondary">
          {entry.walletAddress}
        </ObsidianText>
        <ObsidianText variant="muted">
          Metrics computed {formatTimestamp(metrics.computedAt)}
          {entry.lastSyncedAt ? ` · Last synced ${formatTimestamp(entry.lastSyncedAt)}` : ''}
        </ObsidianText>
        {metrics.historyIncomplete || entry.syncState === 'incomplete' ? (
          <ObsidianText variant="muted">
            Part of this wallet history could not be read, so metrics may be incomplete and
            eligibility stays off.
          </ObsidianText>
        ) : null}
        {entry.syncState === 'failed' ? (
          <ObsidianText variant="muted">
            The last sync failed. Your last completed metrics are kept as they were.
          </ObsidianText>
        ) : null}
      </ObsidianSurface>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Behaviour metrics
        </ObsidianText>
        <ObsidianSurface>
          <View style={styles.metricRow}>
            <Metric label="Realized profit" value={metrics.realizedKnownLamports !== null ? formatSolAmount(metrics.realizedKnownLamports) : 'Unknown'} />
            <Metric label="Win rate" value={winRate} />
          </View>
          <View style={styles.metricRow}>
            <Metric label="Closed trades" value={String(metrics.closedTradeCount)} />
            <Metric label="Total trades" value={String(metrics.totalTradeCount)} />
          </View>
          <View style={styles.metricRow}>
            <Metric label="Average hold" value={metrics.averageHoldSeconds !== null ? formatHold(metrics.averageHoldSeconds) : 'Unknown'} />
            <Metric label="Basis" value={basisLabel(metrics.basisStatus)} />
          </View>
          <ObsidianText variant="muted">
            {metrics.winCount} wins · {metrics.lossCount} losses
            {metrics.firstTradeAt && metrics.lastTradeAt
              ? ` · Trading span ${formatTimestamp(metrics.firstTradeAt)} to ${formatTimestamp(metrics.lastTradeAt)}`
              : ' · No buy or sell history yet'}
          </ObsidianText>
          <ObsidianText variant="muted">
            Eligibility needs at least 20 closed trades over at least 30 days, a completed sync,
            complete history, and known basis. Open gains and short streaks never count.
          </ObsidianText>
        </ObsidianSurface>
      </View>

      <View style={styles.section}>
        <View style={styles.formActions}>
          <Pressable
            accessibilityLabel="Sync tracked wallet now"
            accessibilityRole="button"
            accessibilityState={{ disabled: busy || syncing }}
            disabled={busy || syncing}
            onPress={() => void handleSync()}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
              (busy || syncing) && styles.disabled,
            ]}
          >
            <ObsidianText style={styles.primaryButtonLabel} variant="label">
              {syncing ? 'Syncing…' : 'Sync now'}
            </ObsidianText>
          </Pressable>
          <Pressable
            accessibilityLabel="Remove tracked wallet"
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void handleRemove()}
            style={({ pressed }) => [
              styles.ghostButton,
              pressed && styles.pressed,
              busy && styles.disabled,
            ]}
          >
            <ObsidianText variant="label">
              {confirmRemove ? 'Tap again to remove' : 'Remove'}
            </ObsidianText>
          </Pressable>
        </View>
        {syncing ? (
          <ObsidianText variant="muted">Syncing saved trades. Metrics refresh once the sync completes.</ObsidianText>
        ) : null}
        {actionError ? (
          <ObsidianText accessibilityLiveRegion="polite" style={styles.errorText} variant="supporting">
            {actionError}
          </ObsidianText>
        ) : null}
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Saved trades
        </ObsidianText>
        {detail.tradesError && detail.trades === null ? (
          <ObsidianSurface>
            <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
              Saved trades could not be loaded. {trackedApiErrorMessage(detail.tradesError)}
            </ObsidianText>
            <Pressable
              accessibilityLabel="Retry loading saved trades"
              accessibilityRole="button"
              onPress={detail.refresh}
              style={({ pressed }) => [styles.ghostButton, styles.retryButton, pressed && styles.pressed]}
            >
              <ObsidianText variant="label">Retry</ObsidianText>
            </Pressable>
          </ObsidianSurface>
        ) : detail.trades === null ? (
          <EmptyStateCard
            description="Loading saved trades for this wallet."
            icon={<ActivityIndicator color={palette.colors.accent} />}
            title="Loading trades"
          />
        ) : detail.trades.length > 0 ? (
          <>
            {detail.tradesError ? (
              <ObsidianText accessibilityLiveRegion="polite" variant="muted">
                Showing your last loaded trades. The latest refresh failed, so this list may be
                out of date.
              </ObsidianText>
            ) : null}
            <TradesList trades={detail.trades} />
            {detail.hasMoreTrades ? (
              <View style={styles.retryButton}>
                <Pressable
                  accessibilityLabel="Load more saved trades"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: detail.isLoadingMoreTrades }}
                  disabled={detail.isLoadingMoreTrades}
                  onPress={() => void detail.loadMoreTrades()}
                  style={({ pressed }) => [
                    styles.ghostButton,
                    pressed && styles.pressed,
                    detail.isLoadingMoreTrades && styles.disabled,
                  ]}
                >
                  <ObsidianText variant="label">
                    {detail.isLoadingMoreTrades ? 'Loading…' : 'Load more trades'}
                  </ObsidianText>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : (
          <EmptyStateCard
            description={
              syncing
                ? 'Syncing finalized wallet history. Saved trades appear once the sync finishes.'
                : 'No trades have been saved for this wallet yet. Request a sync to read its public history.'
            }
            icon={<Clock color={palette.colors.textMuted} height={palette.spacing.icon} width={palette.spacing.icon} />}
            title="No saved trades yet"
          />
        )}
      </View>
    </ObsidianScreen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={styles.metric}>
      <ObsidianText variant="muted">{label}</ObsidianText>
      <ObsidianText variant="label">{value}</ObsidianText>
    </View>
  );
}

function TradesList({ trades }: { trades: TrackedWalletTrade[] }) {
  const styles = usePaletteStyles(createStyles);
  return (
    <ObsidianSurface>
      <View style={styles.activityList}>
        {trades.map((trade) => {
          const isSol = trade.normalizedMint === 'SOL';
          const quantity = isSol
            ? formatLamportsToSol(trade.quantityDeltaAtomic)
            : formatAtomicAmount(trade.quantityDeltaAtomic, trade.tokenDecimals);
          return (
            <View key={trade.id} style={styles.activityRow}>
              <View style={styles.activityDetails}>
                <ObsidianText variant="label">
                  {TRADE_LABELS[trade.activityType]}
                  {isSol ? '' : ` · ${trade.symbol ? `$${trade.symbol}` : trade.name}`}
                </ObsidianText>
                <ObsidianText variant="muted">{formatTimestamp(trade.timestamp)}</ObsidianText>
                {trade.basisStatus === 'unknown' ? (
                  <ObsidianText variant="muted">Cost basis unknown</ObsidianText>
                ) : trade.basisStatus === 'partial' ? (
                  <ObsidianText variant="muted">Cost basis partially known</ObsidianText>
                ) : null}
              </View>
              <View style={styles.activityValues}>
                <ObsidianText variant="label">
                  {quantity}
                  {isSol ? ' SOL' : ''}
                </ObsidianText>
                {trade.valueSolLamports !== null ? (
                  <ObsidianText variant="muted">{formatSolAmount(trade.valueSolLamports)}</ObsidianText>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </ObsidianSurface>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    statusRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    section: {
      gap: palette.spacing.small,
    },
    sectionTitle: {
      paddingHorizontal: palette.spacing.small,
    },
    metricRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.card,
    },
    metric: {
      flex: 1,
      gap: palette.spacing.small,
      minWidth: 120,
    },
    formActions: {
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    ghostButton: {
      alignItems: 'center',
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    primaryButton: {
      alignItems: 'center',
      backgroundColor: palette.colors.accent,
      borderRadius: palette.radius.card,
      flex: 2,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    primaryButtonLabel: {
      color: palette.colors.onAccent,
    },
    pressed: {
      opacity: 0.85,
    },
    disabled: {
      opacity: 0.5,
    },
    retryButton: {
      alignSelf: 'flex-start',
      marginTop: palette.spacing.small,
    },
    errorText: {
      color: palette.colors.error,
      fontFamily: palette.fonts.semibold,
    },
    activityList: {
      alignSelf: 'stretch',
      gap: palette.spacing.card,
    },
    activityRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    activityDetails: {
      flex: 1,
      gap: palette.spacing.small,
    },
    activityValues: {
      alignItems: 'flex-end',
      flexShrink: 1,
      gap: palette.spacing.small,
    },
  });
}
