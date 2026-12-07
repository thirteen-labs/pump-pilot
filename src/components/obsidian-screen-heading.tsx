import { View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

type ObsidianScreenHeadingProps = {
  title: string;
  description?: string;
};

export function ObsidianScreenHeading({
  title,
  description,
}: ObsidianScreenHeadingProps) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={styles.container}>
      <ObsidianText accessibilityRole="header" variant="heading">
        {title}
      </ObsidianText>
      {description ? (
        <ObsidianText variant="supporting">{description}</ObsidianText>
      ) : null}
    </View>
  );
}

function createStyles(palette: AppPalette) {
  return {
    container: {
      gap: palette.spacing.small,
    },
  };
}
