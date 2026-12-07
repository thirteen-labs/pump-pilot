import { Link, type Href } from 'expo-router';
import { ArrowRight } from 'iconoir-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

type ObsidianActionLinkProps = {
  href: Href;
  label: string;
};

export function ObsidianActionLink({ href, label }: ObsidianActionLinkProps) {
  const styles = usePaletteStyles(createStyles);
  const { palette } = useAppearance();
  return (
    <Link asChild href={href}>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        style={styles.button}
      >
        <ObsidianText style={styles.label} variant="label">
          {label}
        </ObsidianText>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <ArrowRight
            color={palette.colors.onAccent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        </View>
      </Pressable>
    </Link>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    button: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: palette.colors.lime,
      borderCurve: 'continuous',
      borderRadius: palette.radius.status,
      flexDirection: 'row',
      gap: palette.spacing.small,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.card,
    },
    label: {
      color: palette.colors.onAccent,
    },
  });
}
