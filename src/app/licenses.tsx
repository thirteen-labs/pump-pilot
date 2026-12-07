import { FlashList } from '@shopify/flash-list';
import * as Linking from 'expo-linking';
import { Search } from 'iconoir-react-native';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { LICENSE_ENTRIES, type LicenseEntry } from '@/features/about/licenses.generated';
import { filterLicenseEntries, openExternalUrl } from '@/features/about/licenses';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

const LICENSE_LINK_ERROR = 'Could not open this license link. You can try again later.';

export default function LicensesScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const [query, setQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isOpeningLink, setIsOpeningLink] = useState(false);
  const entries = useMemo(
    () => filterLicenseEntries(LICENSE_ENTRIES, query),
    [query]
  );

  const handleOpenLink = useCallback(async (url: string) => {
    setLinkError(null);
    setIsOpeningLink(true);
    const opened = await openExternalUrl(url, Linking.openURL);
    setIsOpeningLink(false);
    if (!opened) {
      setLinkError(LICENSE_LINK_ERROR);
    }
  }, []);

  const renderEntry = useCallback(
    ({ item }: { item: LicenseEntry }) => (
      <LicenseEntryCard
        disabled={isOpeningLink}
        entry={item}
        onOpenLink={handleOpenLink}
      />
    ),
    [handleOpenLink, isOpeningLink]
  );

  const header = (
    <View style={styles.header}>
      <ObsidianSurface emphasized>
        <ObsidianText accessibilityRole="header" variant="heading">
          Open source licenses
        </ObsidianText>
        <ObsidianText selectable variant="bodySecondary">
          Search the production packages included with Pump Pilot.
        </ObsidianText>
      </ObsidianSurface>

      <View style={styles.searchSection}>
        <ObsidianText accessibilityRole="header" variant="label">
          Find a package or license
        </ObsidianText>
        <View
          style={[
            styles.searchField,
            isSearchFocused && styles.searchFieldFocused,
          ]}
        >
          <Search
            accessibilityElementsHidden
            color={palette.colors.textMuted}
            height={palette.spacing.icon}
            importantForAccessibility="no"
            width={palette.spacing.icon}
          />
          <TextInput
            accessibilityLabel="Search packages or license identifiers"
            autoCapitalize="none"
            autoCorrect={false}
            onBlur={() => setIsSearchFocused(false)}
            onChangeText={setQuery}
            onFocus={() => setIsSearchFocused(true)}
            placeholder="Search by package or license"
            placeholderTextColor={palette.colors.textMuted}
            returnKeyType="search"
            style={styles.searchInput}
            value={query}
          />
          {query ? (
            <Pressable
              accessibilityLabel="Clear license search"
              accessibilityRole="button"
              onPress={() => setQuery('')}
              style={styles.clearButton}
            >
              <ObsidianText variant="label">Clear</ObsidianText>
            </Pressable>
          ) : null}
        </View>
        <ObsidianText accessibilityLiveRegion="polite" variant="muted">
          {query
            ? `${entries.length} matching ${entries.length === 1 ? 'package' : 'packages'}`
            : `${LICENSE_ENTRIES.length} production ${LICENSE_ENTRIES.length === 1 ? 'package' : 'packages'}`}
        </ObsidianText>
      </View>

      {isOpeningLink ? (
        <View style={styles.linkStatus}>
          <ActivityIndicator color={palette.colors.accent} size="small" />
          <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
            Opening license
          </ObsidianText>
        </View>
      ) : null}
      {linkError ? (
        <ObsidianText accessibilityRole="alert" style={styles.error} variant="supporting">
          {linkError}
        </ObsidianText>
      ) : null}
    </View>
  );

  return (
    <FlashList
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      data={entries}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      keyExtractor={(item) => `${item.name}@${item.version}`}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={
        <ObsidianSurface emphasized>
          <ObsidianText accessibilityRole="header" variant="heading">
            {query ? 'No matching licenses' : 'No license entries available'}
          </ObsidianText>
          <ObsidianText variant="bodySecondary">
            {query
              ? 'Try another package name or license identifier.'
              : 'There are no production dependency licenses in this build.'}
          </ObsidianText>
        </ObsidianSurface>
      }
      ListHeaderComponent={header}
      renderItem={renderEntry}
      style={styles.screen}
    />
  );
}

type LicenseEntryCardProps = {
  entry: LicenseEntry;
  disabled: boolean;
  onOpenLink: (url: string) => void;
};

function LicenseEntryCard({
  entry,
  disabled,
  onOpenLink,
}: LicenseEntryCardProps) {
  const styles = usePaletteStyles(createStyles);
  const licenseUrl = entry.licenseUrl;

  return (
    <ObsidianSurface>
      <View style={styles.entryTitle}>
        <ObsidianText selectable style={styles.packageName} variant="label">
          {entry.name}
        </ObsidianText>
        <ObsidianText selectable variant="muted">
          Version {entry.version}
        </ObsidianText>
      </View>
      <ObsidianText selectable variant="supporting">
        {entry.license ?? 'License details unavailable'}
      </ObsidianText>
      {licenseUrl ? (
        <Pressable
          accessibilityLabel={`Open license details for ${entry.name}`}
          accessibilityRole="link"
          disabled={disabled}
          onPress={() => onOpenLink(licenseUrl)}
          style={({ pressed }) => [
            styles.openLink,
            pressed && styles.openLinkPressed,
            disabled && styles.openLinkDisabled,
          ]}
        >
          <ObsidianText variant="label">
            {disabled ? 'Opening…' : 'Open license details'}
          </ObsidianText>
        </Pressable>
      ) : null}
    </ObsidianSurface>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    screen: {
      backgroundColor: palette.colors.background,
    },
    content: {
      flexGrow: 1,
      gap: palette.spacing.section,
      paddingHorizontal: palette.spacing.screen,
      paddingTop: palette.spacing.large,
      paddingBottom: palette.spacing.large,
    },
    header: {
      gap: palette.spacing.section,
    },
    searchSection: {
      gap: palette.spacing.small,
    },
    searchField: {
      alignItems: 'center',
      backgroundColor: palette.colors.surface,
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: palette.spacing.small,
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.card,
    },
    searchFieldFocused: {
      borderColor: palette.colors.accent,
      borderWidth: 2,
    },
    searchInput: {
      color: palette.colors.text,
      flex: 1,
      fontFamily: palette.fonts.regular,
      fontSize: palette.type.body,
      minHeight: palette.spacing.touchTarget,
      paddingVertical: palette.spacing.small,
    },
    clearButton: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      minWidth: palette.spacing.touchTarget,
    },
    separator: {
      height: palette.spacing.small,
    },
    entryTitle: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
      width: '100%',
    },
    packageName: {
      flexShrink: 1,
    },
    openLink: {
      alignItems: 'center',
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: palette.radius.card,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.card,
    },
    openLinkPressed: {
      backgroundColor: palette.colors.selection,
    },
    openLinkDisabled: {
      opacity: 0.6,
    },
    linkStatus: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    error: {
      color: palette.colors.text,
    },
  });
}
