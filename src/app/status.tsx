import { useQuery } from '@tanstack/react-query';
import { useNetworkState, NetworkStateType } from 'expo-network';
import { Lock, Refresh, RefreshCircle } from 'iconoir-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { fetchSystemStatus } from '@/features/status/api';
import {
  COMPONENT_STATUS_LABELS,
  isComponentStale,
  type ComponentHealth,
} from '@/features/status/contracts';
import { useAuth } from '@/features/auth/auth-provider';
import { paperApiErrorMessage, shortMintLabel } from '@/features/portfolio/server-client';
import { useServerPaperAccount } from '@/features/portfolio/use-server-paper';
import { formatSolAmount } from '@/features/portfolio/wallet';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';
import { ApiError } from '@/services/data-api';

const STATUS_REFRESH_MS = 30_000;

export default function StatusScreen() {
  const { palette } = useAppearance();
  const { status: authStatus } = useAuth();
  const signedIn = authStatus === 'signed-in';
  // Signed-in activity reads the server paper order history (spec 0018).
  const serverPaper = useServerPaperAccount({ fetchOrders: true });
  const styles = usePaletteStyles(createStyles);
  const network = useNetworkState();
  const query = useQuery({
    queryKey: ['system-status'],
    queryFn: ({ signal }) => fetchSystemStatus(signal),
    refetchInterval: STATUS_REFRESH_MS,
    retry: false,
  });

  // Staleness is measured against the last successful fetch time.
  const nowMs = query.dataUpdatedAt;

  const errorMessage =
    query.error instanceof ApiError ? query.error.message : null;
  const apiReachable = query.data
    ? 'Reachable'
    : query.error
      ? 'Unreachable'
      : 'Checking…';

  return (
    <ObsidianScreen>
      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Server
        </ObsidianText>
        {query.isLoading && !query.data ? (
          <EmptyStateCard
            description="Checking each service now."
            icon={<ActivityIndicator color={palette.colors.accent} />}
            title="Loading status"
          />
        ) : query.error && !query.data ? (
          <ObsidianSurface>
            <ObsidianText accessibilityRole="header" variant="label">
              Server status unavailable
            </ObsidianText>
            <ObsidianText variant="bodySecondary">
              {errorMessage ?? 'Status could not be loaded.'}
            </ObsidianText>
            <RetryButton busy={query.isFetching} onPress={() => void query.refetch()} />
          </ObsidianSurface>
        ) : query.data ? (
          <ObsidianSurface>
            {errorMessage ? (
              <View style={styles.staleBanner}>
                <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
                  Showing the last checked values. Refresh failed: {errorMessage}
                </ObsidianText>
              </View>
            ) : null}
            <View style={styles.componentList}>
              {query.data.components.map((component) => (
                <ComponentRow key={component.id} component={component} nowMs={nowMs} />
              ))}
            </View>
            <ObsidianText variant="muted">
              Checked {formatTime(query.data.generatedAt)}
              {errorMessage ? ' (stale)' : ''}
            </ObsidianText>
            <RetryButton busy={query.isFetching} onPress={() => void query.refetch()} />
          </ObsidianSurface>
        ) : null}
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Network
        </ObsidianText>
        <ObsidianSurface>
          <StatusRow label="Connection type" value={formatConnectionType(network.type)} />
          <View style={styles.divider} />
          <StatusRow
            label="Internet reachable"
            value={formatOptionalBoolean(network.isInternetReachable)}
          />
          <View style={styles.divider} />
          <StatusRow label="App API reachable" value={apiReachable} />
        </ObsidianSurface>
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Activity
        </ObsidianText>
        {signedIn ? (
          serverPaper.orders && serverPaper.orders.length > 0 ? (
            <ObsidianSurface>
              <View style={styles.componentList}>
                {serverPaper.orders.slice(0, 5).map((order) => (
                  <View key={order.id} style={styles.componentRow}>
                    <View style={styles.componentText}>
                      <ObsidianText variant="label">
                        {order.side === 'buy' ? 'Paper buy' : 'Paper sell'} ·{' '}
                        {shortMintLabel(order.mint)}
                      </ObsidianText>
                      <ObsidianText variant="muted">{formatTime(order.occurredAt)}</ObsidianText>
                    </View>
                    <ObsidianText variant="label">
                      {order.side === 'buy' ? '-' : '+'}
                      {formatSolAmount(order.grossSolLamports)}
                    </ObsidianText>
                  </View>
                ))}
              </View>
            </ObsidianSurface>
          ) : serverPaper.ordersError && serverPaper.orders === null ? (
            <ObsidianSurface>
              <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
                Your server paper orders could not be loaded.{' '}
                {paperApiErrorMessage(serverPaper.ordersError)}
              </ObsidianText>
              <Pressable
                accessibilityLabel="Retry loading activity"
                accessibilityRole="button"
                onPress={() => void serverPaper.refreshOrders()}
                style={({ pressed }) => [
                  styles.refreshRow,
                  pressed && styles.pressed,
                  serverPaper.ordersLoading && styles.disabled,
                ]}
              >
                <Refresh
                  color={palette.colors.accent}
                  height={palette.spacing.icon}
                  width={palette.spacing.icon}
                />
                <ObsidianText variant="label">Retry</ObsidianText>
              </Pressable>
            </ObsidianSurface>
          ) : serverPaper.orders === null ? (
            <EmptyStateCard
              description="Loading your server paper orders."
              icon={<ActivityIndicator color={palette.colors.accent} />}
              title="Loading activity"
            />
          ) : (
            <EmptyStateCard
              description="Your signals, executions, and risk events will appear here once your account has trading activity."
              icon={
                <RefreshCircle
                  color={palette.colors.textMuted}
                  height={palette.spacing.icon}
                  width={palette.spacing.icon}
                />
              }
              title="No activity yet"
            />
          )
        ) : (
          <EmptyStateCard
            description="Sign in to see your signals, executions, and risk events here. Activity appears once your account has trading events."
            icon={
              <Lock
                color={palette.colors.textMuted}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            title="Sign in required"
          />
        )}
      </View>
    </ObsidianScreen>
  );
}

function ComponentRow({
  component,
  nowMs,
}: {
  component: ComponentHealth;
  nowMs: number;
}) {
  const styles = usePaletteStyles(createStyles);
  const stale = isComponentStale(component.checkedAt, nowMs);

  return (
    <View style={styles.componentRow}>
      <View style={styles.componentText}>
        <ObsidianText variant="label">{component.label}</ObsidianText>
        <ObsidianText variant="muted">
          Checked {formatTime(component.checkedAt)}
          {stale ? ' · stale' : ''}
        </ObsidianText>
      </View>
      <ObsidianText variant="label">
        {COMPONENT_STATUS_LABELS[component.status]}
      </ObsidianText>
    </View>
  );
}

function StatusRow({ label, value }: { label: string; value: string }) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={styles.componentRow}>
      <ObsidianText variant="label">{label}</ObsidianText>
      <ObsidianText selectable variant="supporting">
        {value}
      </ObsidianText>
    </View>
  );
}

function RetryButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.refreshRow,
        pressed && styles.pressed,
        busy && styles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={palette.colors.accent} size="small" />
      ) : (
        <Refresh
          color={palette.colors.accent}
          height={palette.spacing.icon}
          width={palette.spacing.icon}
        />
      )}
      <ObsidianText variant="label">{busy ? 'Checking…' : 'Refresh status'}</ObsidianText>
      <View aria-hidden>
        <RefreshCircle
          color={palette.colors.textMuted}
          height={palette.spacing.iconSmall}
          width={palette.spacing.iconSmall}
        />
      </View>
    </Pressable>
  );
}

function formatConnectionType(type: NetworkStateType | undefined): string {
  switch (type) {
    case NetworkStateType.WIFI:
      return 'Wi-Fi';
    case NetworkStateType.CELLULAR:
      return 'Mobile data';
    case NetworkStateType.NONE:
      return 'No connection';
    case NetworkStateType.ETHERNET:
      return 'Ethernet';
    case NetworkStateType.VPN:
      return 'VPN';
    case NetworkStateType.BLUETOOTH:
      return 'Bluetooth';
    default:
      return 'Unknown';
  }
}

function formatOptionalBoolean(value: boolean | undefined): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return 'Unknown';
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'time unavailable';
  return date.toLocaleTimeString();
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    section: {
      gap: palette.spacing.small,
    },
    sectionTitle: {
      paddingHorizontal: palette.spacing.small,
    },
    componentList: {
      alignSelf: 'stretch',
      gap: palette.spacing.card,
    },
    componentRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    componentText: {
      flex: 1,
      gap: palette.spacing.small / 2,
    },
    staleBanner: {
      alignSelf: 'stretch',
    },
    refreshRow: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexDirection: 'row',
      gap: palette.spacing.small,
      minHeight: palette.spacing.touchTarget,
    },
    pressed: {
      opacity: 0.75,
    },
    disabled: {
      opacity: 0.6,
    },
    divider: {
      backgroundColor: palette.colors.border,
      height: 1,
    },
  });
}
