import * as Linking from 'expo-linking';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { openExternalUrl, summarizeLicenseEntries } from '@/features/about/licenses';
import { LICENSE_ENTRIES } from '@/features/about/licenses.generated';
import { TOOL_ENTRIES } from '@/features/about/tools';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

const LINK_ERROR = 'Could not open this link. You can try again later.';

export default function ToolsUsedScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const [isOpeningLink, setIsOpeningLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const summaries = useMemo(() => summarizeLicenseEntries(LICENSE_ENTRIES), []);
  const packageCount = summaries.reduce((total, summary) => total + summary.count, 0);

  const handleOpenLink = useCallback(async (url: string) => {
    setLinkError(null);
    setIsOpeningLink(true);
    const opened = await openExternalUrl(url, Linking.openURL);
    setIsOpeningLink(false);
    if (!opened) {
      setLinkError(LINK_ERROR);
    }
  }, []);

  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <ObsidianText accessibilityRole="header" variant="heading">
          Tools used
        </ObsidianText>
        <ObsidianText selectable variant="bodySecondary">
          The technologies behind Pump Pilot and a summary of the licenses in this build.
        </ObsidianText>
      </ObsidianSurface>

      {isOpeningLink ? (
        <View style={styles.linkStatus}>
          <ActivityIndicator color={palette.colors.accent} size="small" />
          <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
            Opening link
          </ObsidianText>
        </View>
      ) : null}
      {linkError ? (
        <ObsidianText accessibilityRole="alert" style={styles.error} variant="supporting">
          {linkError}
        </ObsidianText>
      ) : null}

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" variant="label">
          Built with
        </ObsidianText>
        <ObsidianSurface>
          {TOOL_ENTRIES.map((tool, index) => (
            <View key={tool.name}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <InfoLinkRow
                accessibilityLabel={`Open ${tool.name} website`}
                detail={tool.purpose}
                disabled={isOpeningLink}
                label={tool.name}
                onOpenLink={handleOpenLink}
                url={tool.url}
              />
            </View>
          ))}
        </ObsidianSurface>
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" variant="label">
          License types
        </ObsidianText>
        <ObsidianText selectable variant="supporting">
          {`${packageCount} production ${packageCount === 1 ? 'package' : 'packages'} across ${
            summaries.length
          } ${summaries.length === 1 ? 'license type' : 'license types'}.`}
        </ObsidianText>
        <ObsidianSurface>
          {summaries.map((summary, index) => (
            <View key={summary.label}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <InfoLinkRow
                accessibilityLabel={`Open details for ${summary.label} license`}
                detail={`${summary.count} ${summary.count === 1 ? 'package' : 'packages'}`}
                disabled={isOpeningLink}
                label={summary.label}
                onOpenLink={handleOpenLink}
                url={summary.url}
              />
            </View>
          ))}
        </ObsidianSurface>
      </View>

      <ObsidianActionLink href="/(tabs)/settings" label="Back to Settings" />
    </ObsidianScreen>
  );
}

type InfoLinkRowProps = {
  accessibilityLabel: string;
  detail: string;
  disabled: boolean;
  label: string;
  onOpenLink: (url: string) => void;
  url: string | null;
};

/** Shared row for both tool links and summarized license links. */
function InfoLinkRow({
  accessibilityLabel,
  detail,
  disabled,
  label,
  onOpenLink,
  url,
}: InfoLinkRowProps) {
  const styles = usePaletteStyles(createStyles);
  const content = (
    <>
      <View style={styles.rowContent}>
        <ObsidianText selectable variant="label">
          {label}
        </ObsidianText>
        <ObsidianText variant="supporting">{detail}</ObsidianText>
      </View>
      {url ? <ObsidianText variant="muted">Open</ObsidianText> : null}
    </>
  );

  if (!url) {
    return <View style={styles.row}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="link"
      disabled={disabled}
      onPress={() => onOpenLink(url)}
      style={({ pressed }) => [
        styles.row,
        styles.rowPressable,
        pressed && styles.rowPressed,
        disabled && styles.rowDisabled,
      ]}
    >
      {content}
    </Pressable>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    section: {
      gap: palette.spacing.small,
    },
    linkStatus: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    error: {
      color: palette.colors.text,
    },
    divider: {
      backgroundColor: palette.colors.border,
      height: 1,
    },
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.medium,
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    rowPressable: {
      borderRadius: palette.radius.card,
    },
    rowPressed: {
      backgroundColor: palette.colors.selection,
    },
    rowDisabled: {
      opacity: 0.6,
    },
    rowContent: {
      flex: 1,
      gap: palette.spacing.small,
    },
  });
}
