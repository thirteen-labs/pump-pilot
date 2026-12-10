import type { PropsWithChildren } from 'react';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  MaxContentWidth,
  TabBarHeight,
  type AppPalette,
} from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';

export function ObsidianScreen({ children }: PropsWithChildren) {
  const { palette } = useAppearance();
  const { bottom } = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(palette, bottom), [palette, bottom]);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}
    >
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  );
}

function createStyles(palette: AppPalette, bottomInset: number) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: palette.colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: palette.spacing.screen,
      paddingTop: palette.spacing.large,
      // Clear the floating tab bar (and the home indicator on iOS/Android).
      paddingBottom: TabBarHeight + bottomInset + palette.spacing.large,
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
