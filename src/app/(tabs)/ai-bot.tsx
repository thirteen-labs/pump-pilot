import { Sparks } from 'iconoir-react-native';
import { StyleSheet, View } from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

export default function AiBotScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label="Paused" />
          <ObsidianStatusLabel label="Paper mode" tone="secondary" />
        </View>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.icon}
        >
          <Sparks
            color={palette.colors.accent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          Bot controls are not available yet.
        </ObsidianText>
      </ObsidianSurface>
    </ObsidianScreen>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    statusRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    icon: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: palette.radius.card,
      borderWidth: 1,
      height: palette.spacing.touchTarget,
      justifyContent: 'center',
      width: palette.spacing.touchTarget,
    },
  });
}
