import { router } from 'expo-router';
import { UserCircle } from 'iconoir-react-native';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

const LIGHT_BRAND_ICON = require('../../assets/images/black.png');
const DARK_BRAND_ICON = require('../../assets/images/favicon.png');

export function AppHeaderBrand() {
  const { isDark } = useAppearance();
  const styles = usePaletteStyles(createStyles);

  return (
    <View aria-hidden style={styles.brand}>
      <Image
        resizeMode="contain"
        source={isDark ? DARK_BRAND_ICON : LIGHT_BRAND_ICON}
        style={styles.brandIcon}
      />
    </View>
  );
}

export function AppHeaderProfileButton() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);

  return (
    <Pressable
      accessibilityLabel="Open user profile"
      accessibilityRole="link"
      onPress={() => router.push('/user-profile')}
      style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
    >
      <UserCircle
        color={palette.colors.accent}
        height={palette.spacing.icon}
        width={palette.spacing.icon}
      />
    </Pressable>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    brand: {
      alignItems: 'center',
      height: palette.spacing.touchTarget,
      justifyContent: 'center',
      width: palette.spacing.touchTarget,
    },
    brandIcon: {
      height: 28,
      width: 28,
    },
    profile: {
      alignItems: 'center',
      borderRadius: palette.radius.status,
      height: palette.spacing.touchTarget,
      justifyContent: 'center',
      width: palette.spacing.touchTarget,
    },
    pressed: {
      backgroundColor: palette.colors.selection,
    },
  });
}
