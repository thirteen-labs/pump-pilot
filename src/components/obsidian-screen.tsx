import type { PropsWithChildren } from 'react';
import { ScrollView } from 'react-native';

import type { AppPalette } from '@/constants/theme';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

export function ObsidianScreen({ children }: PropsWithChildren) {
  const styles = usePaletteStyles(createStyles);
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}
    >
      {children}
    </ScrollView>
  );
}

function createStyles(palette: AppPalette) {
  return {
    screen: {
      flex: 1,
      backgroundColor: palette.colors.background,
    },
    content: {
      flexGrow: 1,
      gap: palette.spacing.section,
      paddingHorizontal: palette.spacing.screen,
      paddingTop: palette.spacing.large,
      paddingBottom: palette.spacing.large,
    },
  };
}
