import type { PropsWithChildren } from 'react';
import { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  MaxContentWidth,
  TabBarHeight,
  type AppPalette,
} from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';

type ObsidianScreenProps = PropsWithChildren<{
  /** Pull-to-refresh wiring; omit both to keep the plain scroll screen. */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Set only on tab screens so their content clears the floating tab bar. */
  tabBarInset?: boolean;
}>;

export function ObsidianScreen({
  children,
  refreshing = false,
  onRefresh,
  tabBarInset = false,
}: ObsidianScreenProps) {
  const { palette } = useAppearance();
  const { bottom } = useSafeAreaInsets();
  const styles = useMemo(
    () => createStyles(palette, bottom, tabBarInset),
    [palette, bottom, tabBarInset]
  );

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            colors={[palette.colors.accent]}
            onRefresh={onRefresh}
            refreshing={refreshing}
            tintColor={palette.colors.accent}
          />
        ) : undefined
      }
      style={styles.screen}
    >
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  );
}

function createStyles(palette: AppPalette, bottomInset: number, tabBarInset: boolean) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: palette.colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: palette.spacing.screen,
      paddingTop: palette.spacing.large,
      // Only tab screens clear the floating bar. Stack screens rely on
      // contentInsetAdjustmentBehavior for the home indicator instead.
      paddingBottom: tabBarInset
        ? TabBarHeight + bottomInset + palette.spacing.large
        : palette.spacing.large,
    },
    inner: {
      alignSelf: 'center',
      flexGrow: 1,
      gap: palette.spacing.section,
      maxWidth: MaxContentWidth,
      width: '100%',
    },
  });
}
