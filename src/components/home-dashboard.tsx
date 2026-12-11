import { Link, type Href } from 'expo-router';
import { ArrowUpRight } from 'iconoir-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';
import {
  sectionAsOf,
  sectionData,
  type HomeAccountPreview,
  type HomeActivityPreview,
  type HomeBotPreview,
  type HomeDashboardSection,
  type HomePositionPreview,
} from '@/features/home/dashboard';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

type DashboardSectionFrameProps = {
  title: string;
  status: HomeDashboardSection<unknown>['status'];
  unavailableMessage: string;
  asOf?: string;
  href?: Href;
  isEmpty?: boolean;
  emptyMessage?: string;
  children?: ReactNode;
};

function DashboardSectionFrame({
  title,
  status,
  unavailableMessage,
  asOf,
  href,
  isEmpty = false,
  emptyMessage,
  children,
}: DashboardSectionFrameProps) {
  const styles = usePaletteStyles(createStyles);

  return (
    <ObsidianSurface>
      <View style={styles.sectionHeader}>
        <ObsidianText accessibilityRole="header" variant="label">
          {title}
        </ObsidianText>
        {href ? <DashboardSectionLink href={href} title={title} /> : null}
      </View>

      {status === 'loading' ? <DashboardSectionSkeleton title={title} /> : null}
      {status === 'unavailable' ? (
        <ObsidianText
          accessibilityLiveRegion="polite"
          style={styles.message}
          variant="bodySecondary"
        >
          {unavailableMessage}
        </ObsidianText>
      ) : null}
      {(status === 'available' || status === 'stale') && isEmpty ? (
        <ObsidianText style={styles.message} variant="bodySecondary">
          {emptyMessage}
        </ObsidianText>
      ) : null}
      {status !== 'loading' && !((status === 'available' || status === 'stale') && isEmpty)
        ? children
        : null}
      {(status === 'available' || status === 'stale') && asOf ? (
        <ObsidianText accessibilityLiveRegion="polite" style={styles.timestamp} variant="muted">
          {status === 'stale' ? 'Stale — as of ' : 'As of '}
          {formatTimestamp(asOf)}
        </ObsidianText>
      ) : null}
    </ObsidianSurface>
  );
}

function DashboardSectionLink({ href, title }: { href: Href; title: string }) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const label = `View all ${title.toLowerCase()}`;

  return (
    <Link asChild href={href}>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="link"
        style={({ pressed }) => [styles.sectionAction, pressed && styles.pressed]}
      >
        <ObsidianText style={styles.sectionActionLabel} variant="label">
          View all
        </ObsidianText>
        <View aria-hidden style={styles.sectionActionIcon}>
          <ArrowUpRight
            color={palette.colors.accent}
            height={palette.spacing.iconSmall}
            width={palette.spacing.iconSmall}
          />
        </View>
      </Pressable>
    </Link>
  );
}

function DashboardSectionSkeleton({ title }: { title: string }) {
  const styles = usePaletteStyles(createStyles);

  return (
    <View style={styles.skeleton}>
      <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
        Loading {title.toLowerCase()}
      </ObsidianText>
      <View aria-hidden style={[styles.skeletonBlock, styles.skeletonWide]} />
      <View aria-hidden style={[styles.skeletonBlock, styles.skeletonMedium]} />
      <View aria-hidden style={[styles.skeletonBlock, styles.skeletonShort]} />
    </View>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  const styles = usePaletteStyles(createStyles);

  return (
    <View style={styles.metricRow}>
      <ObsidianText style={styles.metricLabel} variant="bodySecondary">
        {label}
      </ObsidianText>
      <ObsidianText selectable style={styles.metricValue} variant="label">
        {value}
      </ObsidianText>
    </View>
  );
}

function formatSol(value: string | null) {
  return value === null ? 'Unavailable' : `${value} SOL`;
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function HomeAccountSection({
  section,
}: {
  section: HomeDashboardSection<HomeAccountPreview>;
}) {
  const styles = usePaletteStyles(createStyles);
  const account = sectionData(section);
  const mode =
    account?.mode === 'paper' ? 'Paper' : account?.mode === 'live' ? 'Live' : 'Unavailable';

  return (
    <DashboardSectionFrame
      asOf={sectionAsOf(section)}
      status={section.status}
      title="Account snapshot"
      unavailableMessage="Account data is unavailable right now. Balances and P&L are never shown as zero when they cannot be loaded."
    >
      <View style={styles.metricList}>
        <MetricRow label="Mode" value={mode} />
        <MetricRow label="Balance" value={formatSol(account?.balanceSol ?? null)} />
        <MetricRow label="Exposure" value={formatSol(account?.exposureSol ?? null)} />
        <MetricRow
          label="Realized P&L"
          value={formatSol(account?.realizedPnlSol ?? null)}
        />
        <MetricRow
          label="Unrealized P&L"
          value={formatSol(account?.unrealizedPnlSol ?? null)}
        />
        <MetricRow label="Daily loss" value={formatSol(account?.dailyLossSol ?? null)} />
      </View>
    </DashboardSectionFrame>
  );
}

export function HomeBotSection({ section }: { section: HomeDashboardSection<HomeBotPreview> }) {
  const styles = usePaletteStyles(createStyles);
  const bot = sectionData(section);

  return (
    <DashboardSectionFrame
      asOf={sectionAsOf(section)}
      href="/(tabs)/ai-bot"
      status={section.status}
      title="Automation"
      unavailableMessage="Bot and emergency stop data are not connected."
    >
      <View style={styles.metricList}>
        <MetricRow label="Bot state" value={bot?.state ?? 'Unavailable'} />
        <MetricRow label="Emergency stop" value={bot?.emergencyStopState ?? 'Unavailable'} />
        <MetricRow
          label="Active strategies"
          value={
            bot?.activeStrategyCount === null || bot?.activeStrategyCount === undefined
              ? 'Unavailable'
              : String(bot.activeStrategyCount)
          }
        />
      </View>
    </DashboardSectionFrame>
  );
}

function HomePositionRow({ item }: { item: HomePositionPreview }) {
  const styles = usePaletteStyles(createStyles);

  return (
    <View style={styles.previewRow}>
      <ObsidianText style={styles.previewIdentity} variant="label">
        {item.displayLabel}
      </ObsidianText>
      <View style={styles.previewValues}>
        <ObsidianText variant="supporting">Exposure {formatSol(item.exposureSol)}</ObsidianText>
        <ObsidianText variant="muted">P&L {formatSol(item.unrealizedPnlSol)}</ObsidianText>
      </View>
    </View>
  );
}

export function HomePositionsSection({
  section,
}: {
  section: HomeDashboardSection<{ items: HomePositionPreview[] }>;
}) {
  const styles = usePaletteStyles(createStyles);
  const data = sectionData(section);
  const isEmpty = data !== null && data.items.length === 0;

  return (
    <DashboardSectionFrame
      asOf={sectionAsOf(section)}
      emptyMessage="No open positions"
      href="/(tabs)/portfolio"
      isEmpty={isEmpty}
      status={section.status}
      title="Open positions"
      unavailableMessage="Position data is unavailable right now."
    >
      {data ? (
        <View style={styles.previewList}>
          {data.items.map((item) => (
            <HomePositionRow item={item} key={item.normalizedMint} />
          ))}
        </View>
      ) : null}
    </DashboardSectionFrame>
  );
}

function HomeActivityRow({ item }: { item: HomeActivityPreview }) {
  const styles = usePaletteStyles(createStyles);

  return (
    <View style={styles.activityRow}>
      <View style={styles.activityHeading}>
        <ObsidianText variant="label">{item.eventType}</ObsidianText>
        <ObsidianText variant="muted">{item.status}</ObsidianText>
      </View>
      <ObsidianText variant="bodySecondary">{item.tokenOrStrategyLabel}</ObsidianText>
      <ObsidianText variant="muted">{formatTimestamp(item.occurredAt)}</ObsidianText>
    </View>
  );
}

export function HomeActivitySection({
  section,
}: {
  section: HomeDashboardSection<{ items: HomeActivityPreview[] }>;
}) {
  const styles = usePaletteStyles(createStyles);
  const data = sectionData(section);
  const isEmpty = data !== null && data.items.length === 0;

  return (
    <DashboardSectionFrame
      asOf={sectionAsOf(section)}
      emptyMessage="No recent activity"
      href="/(tabs)/ai-bot"
      isEmpty={isEmpty}
      status={section.status}
      title="Recent activity"
      unavailableMessage="Recent activity is unavailable right now."
    >
      {data ? (
        <View style={styles.previewList}>
          {data.items.map((item) => (
            <HomeActivityRow item={item} key={item.eventId} />
          ))}
        </View>
      ) : null}
    </DashboardSectionFrame>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    sectionHeader: {
      alignItems: 'center',
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    sectionAction: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      borderRadius: palette.radius.status,
      display: 'flex',
      flexDirection: 'row',
      flexShrink: 0,
      gap: palette.spacing.medium,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
    },
    sectionActionLabel: {
      flexShrink: 0,
    },
    sectionActionIcon: {
      alignItems: 'center',
      display: 'flex',
      flexDirection: 'row',
      flexShrink: 0,
      justifyContent: 'center',
    },
    pressed: {
      backgroundColor: palette.colors.selection,
    },
    message: {
      alignSelf: 'stretch',
    },
    timestamp: {
      alignSelf: 'stretch',
    },
    skeleton: {
      alignSelf: 'stretch',
      gap: palette.spacing.small,
    },
    skeletonBlock: {
      backgroundColor: palette.colors.raised,
      borderRadius: palette.radius.status,
      height: palette.spacing.card,
    },
    skeletonWide: {
      width: '100%',
    },
    skeletonMedium: {
      width: '72%',
    },
    skeletonShort: {
      width: '48%',
    },
    metricList: {
      alignSelf: 'stretch',
      gap: palette.spacing.medium,
    },
    metricRow: {
      alignItems: 'center',
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    metricLabel: {
      flex: 1,
    },
    metricValue: {
      flexShrink: 1,
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
    },
    previewList: {
      alignSelf: 'stretch',
      gap: palette.spacing.card,
    },
    previewRow: {
      alignItems: 'center',
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    previewIdentity: {
      flex: 1,
    },
    previewValues: {
      alignItems: 'flex-end',
      flexShrink: 1,
      gap: palette.spacing.small,
    },
    activityRow: {
      alignSelf: 'stretch',
      gap: palette.spacing.small,
    },
    activityHeading: {
      alignItems: 'center',
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
  });
}
