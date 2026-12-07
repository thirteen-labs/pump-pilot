import { StyleSheet, View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

type ObsidianStatusLabelProps = {
  label: string;
  tone?: 'primary' | 'secondary';
};

export function ObsidianStatusLabel({
  label,
  tone = 'primary',
}: ObsidianStatusLabelProps) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={styles.container}>
      <ObsidianText variant={tone === 'primary' ? 'label' : 'supporting'}>
        {label}
      </ObsidianText>
    </View>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    container: {
      alignSelf: 'flex-start',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: palette.radius.status,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: 32,
      paddingHorizontal: palette.spacing.card,
      paddingVertical: palette.spacing.small,
    },
  });
}
