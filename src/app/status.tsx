import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNetworkState, NetworkStateType } from 'expo-network';
import { Lock, Refresh, RefreshCircle } from 'iconoir-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { fetchActivity, fetchSystemStatus } from '@/features/status/api';
import {
  ACTIVITY_CATEGORY_LABELS,
  COMPONENT_STATUS_LABELS,
  isComponentStale,
  type ActivityCategory,
  type ActivityEvent,
  type ComponentHealth,
} from '@/features/status/contracts';
import { useAuth } from '@/features/auth/auth-provider';
import { isDefinitiveSessionEnd, NETWORK_COPY } from '@/features/auth/client';
import { formatSolAmount } from '@/features/portfolio/wallet';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';
import { ApiError } from '@/services/data-api';

const STATUS_REFRESH_MS = 30_000;

type ActivityFilter = 'all' | 'execution' | 'cash';

const FILTER_OPTIONS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'execution', label: 'Executions' },
  { value: 'cash', label: 'Cash' },
];

function activityErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SESSION_INVALID' || error.status === 401) {
      return 'Your session is no longer valid. Sign in again.';
    }
    if (error.code === 'NETWORK_ERROR' || error.code === 'REQUEST_TIMEOUT' || error.status === 0) {
      return NETWORK_COPY;
    }
  }
  return 'Activity could not be loaded right now.';
}

export default function StatusScreen() {
  const { palette } = useAppearance();
  const auth = useAuth();
  const signedIn = auth.status === 'signed-in';
  const styles = usePaletteStyles(createStyles);
  const network = useNetworkState();
  const query = useQuery({
    queryKey: ['system-status'],
    queryFn: ({ signal }) => fetchSystemStatus(signal),
    refetchInterval: STATUS_REFRESH_MS,
    retry: false,
  });

  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const activityTypes: ActivityCategory[] =
    filter === 'all' ? ['execution', 'cash'] : [filter];

  const activityQuery = useInfiniteQuery({
    queryKey: ['status-activity', auth.sessionId, activityTypes.join(',')],
    enabled: signedIn,
    retry: false,
    initialPageParam: undefined as string | undefined,
    refetchInterval: STATUS_REFRESH_MS,
    queryFn: async ({ pageParam }) => {
      const token = await auth.getAccessToken();
      if (!token) {
        // Soft failure (offline refresh): keep held pages, mark stale.
        throw new ApiError('The server could not be reached.', 0, 'NETWORK_ERROR');
      }
      try {
        return await fetchActivity(token, { limit: 25, cursor: pageParam, types: activityTypes });
      } catch (error) {
        if (isDefinitiveSessionEnd(error)) auth.expireSession();
        throw error;
      }
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const pages = activityQuery.data?.pages;
  const events: ActivityEvent[] = [];
  const seenEventIds = new Set<string>();
  for (const page of pages ?? []) {
    for (const event of page.events) {
      if (!seenEventIds.has(event.id)) {
        seenEventIds.add(event.id);
        events.push(event);
      }
    }
  }
  const sources = pages?.[0]?.sources;
  const unavailableLabels = (sources ?? [])
    .filter((source) => source.status === 'unavailable')
    .map((source) => ACTIVITY_CATEGORY_LABELS[source.category]);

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
    <ObsidianScreen
      onRefresh={signedIn ? () => void activityQuery.refetch() : undefined}
      refreshing={signedIn && activityQuery.isRefetching && !activityQuery.isFetchingNextPage}
    >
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
          <>
            <View style={styles.filterRow}>
              {FILTER_OPTIONS.map((option) => {
                const selected = filter === option.value;
                return (
                  <Pressable
                    accessibilityLabel={`Show ${option.label.toLowerCase()} activity`}
                    accessibilityRole="radio"
                    aria-checked={selected}
                    key={option.value}
                    onPress={() => {
                      setFilter(option.value);
                      setExpandedId(null);
                    }}
                    style={({ pressed }) => [
                      styles.filterOption,
                      selected && styles.filterOptionSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <ObsidianText variant="label">{option.label}</ObsidianText>
                  </Pressable>
                );
              })}
            </View>

            {activityQuery.isLoading && !pages ? (
              <EmptyStateCard
                description="Loading your server paper activity."
                icon={<ActivityIndicator color={palette.colors.accent} />}
                title="Loading activity"
              />
            ) : activityQuery.error && !pages ? (
              <ObsidianSurface>
                <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
                  Your activity could not be loaded. {activityErrorMessage(activityQuery.error)}
                </ObsidianText>
                <RetryButton
                  busy={activityQuery.isFetching}
                  label="Retry loading activity"
                  onPress={() => void activityQuery.refetch()}
                />
              </ObsidianSurface>
            ) : (
              <ObsidianSurface>
                {activityQuery.error ? (
                  <View style={styles.staleBanner}>
                    <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
                      Showing your last loaded activity; the latest refresh failed, so this list
                      may be out of date.
                    </ObsidianText>
                    <RetryButton
                      busy={activityQuery.isFetching}
                      label="Retry refreshing activity"
                      onPress={() => void activityQuery.refetch()}
                    />
                  </View>
                ) : null}
                {events.length > 0 ? (
                  <View style={styles.componentList}>
                    {events.map((event) => (
                      <ActivityRow
                        event={event}
                        expanded={expandedId === event.id}
                        key={event.id}
                        onToggle={() =>
                          setExpandedId((current) => (current === event.id ? null : event.id))
                        }
                      />
                    ))}
                  </View>
                ) : (
                  <ObsidianText variant="bodySecondary">
                    {filter === 'cash'
                      ? 'No cash movements yet. Deposits and withdrawals will appear here.'
                      : filter === 'execution'
                        ? 'No paper fills yet. Confirmed paper buys and sells will appear here.'
                        : 'No activity yet. Paper deposits, withdrawals, and fills will appear here once your account has trading activity.'}
                  </ObsidianText>
                )}
                {activityQuery.hasNextPage ? (
                  <Pressable
                    accessibilityLabel="Load more activity"
                    accessibilityRole="button"
                    accessibilityState={{ disabled: activityQuery.isFetchingNextPage }}
                    disabled={activityQuery.isFetchingNextPage}
                    onPress={() => void activityQuery.fetchNextPage()}
                    style={({ pressed }) => [
                      styles.refreshRow,
                      pressed && styles.pressed,
                      activityQuery.isFetchingNextPage && styles.disabled,
                    ]}
                  >
                    <ObsidianText variant="label">
                      {activityQuery.isFetchingNextPage ? 'Loading more…' : 'Load more activity'}
                    </ObsidianText>
                  </Pressable>
                ) : null}
                {unavailableLabels.length > 0 ? (
                  <ObsidianText variant="muted">
                    {unavailableLabels.join(', ')} aren’t connected yet, so they show as
                    unavailable rather than empty.
                  </ObsidianText>
                ) : null}
              </ObsidianSurface>
            )}
          </>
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

function ActivityRow({
  event,
  expanded,
  onToggle,
}: {
  event: ActivityEvent;
  expanded: boolean;
  onToggle: () => void;
}) {
  const styles = usePaletteStyles(createStyles);
  const amount =
    event.amountLamports === null
      ? null
      : `${event.amountLamports.startsWith('-') ? '' : '+'}${formatSolAmount(event.amountLamports)}`;

  return (
    <View>
      <Pressable
        accessibilityLabel={`${event.type} ${event.label ?? ''} ${event.status}`}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={({ pressed }) => [styles.componentRow, pressed && styles.pressed]}
      >
        <View style={styles.componentText}>
          <ObsidianText variant="label">
            {event.type}
            {event.label ? ` · ${event.label}` : ''}
          </ObsidianText>
          <ObsidianText variant="muted">
            {event.status} · {formatTime(event.occurredAt)}
          </ObsidianText>
        </View>
        {amount ? <ObsidianText variant="label">{amount}</ObsidianText> : null}
      </Pressable>
      {expanded ? (
        <View style={styles.detailList}>
          {event.details.map((detail) => (
            <View key={detail.label} style={styles.detailRow}>
              <ObsidianText variant="muted">{detail.label}</ObsidianText>
              <ObsidianText selectable style={styles.detailValue} variant="supporting">
                {detail.value}
              </ObsidianText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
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

function RetryButton({
  busy,
  label = 'Refresh status',
  onPress,
}: {
  busy: boolean;
  label?: string;
  onPress: () => void;
}) {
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
      <ObsidianText variant="label">{busy ? 'Checking…' : label}</ObsidianText>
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
      gap: palette.spacing.small,
      marginBottom: palette.spacing.small,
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
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    filterOption: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
    },
    filterOptionSelected: {
      borderColor: palette.colors.accent,
      backgroundColor: palette.colors.selection,
    },
    detailList: {
      alignSelf: 'stretch',
      gap: palette.spacing.small / 2,
      paddingVertical: palette.spacing.small,
    },
    detailRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    detailValue: {
      flexShrink: 1,
      textAlign: 'right',
    },
  });
}
