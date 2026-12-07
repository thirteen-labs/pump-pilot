import { HomeSimple, Search } from 'iconoir-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianScreenHeading } from '@/components/obsidian-screen-heading';
import type { AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

export default function HomeScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  return (
    <ObsidianScreen>
      <View style={styles.brand}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.brandMark}
        >
          <HomeSimple
            color={palette.colors.accent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        </View>
        <Text style={styles.brandName}>PUMP PILOT AI</Text>
      </View>
      <ObsidianScreenHeading title="Your trading starts here." />
      <EmptyStateCard
        description="Market data is not connected yet."
        icon={
          <Search
            color={palette.colors.accent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        }
        title="Market status"
      />
      <ObsidianActionLink href="/(tabs)/discover" label="Explore Discover" />
    </ObsidianScreen>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    brand: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    brandMark: {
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
    brandName: {
      color: palette.colors.accent,
      fontFamily: palette.fonts.bold,
      fontSize: palette.type.label,
      letterSpacing: 1.2,
    },
  });
}
