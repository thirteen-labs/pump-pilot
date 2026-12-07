import type { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

type SurfaceCardProps = PropsWithChildren<{
  emphasized?: boolean;
}>;

export function ObsidianSurface({
  children,
  emphasized = false,
}: SurfaceCardProps) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={[styles.card, emphasized && styles.emphasized]}>
      {children}
    </View>
  );
}

export const SurfaceCard = ObsidianSurface;

type EmptyStateCardProps = {
  icon: ReactNode;
  title: string;
  description: string;
  emphasized?: boolean;
};

export function EmptyStateCard({
  icon,
  title,
  description,
  emphasized = false,
}: EmptyStateCardProps) {
  const styles = usePaletteStyles(createStyles);
  return (
    <ObsidianSurface emphasized={emphasized}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.icon}
      >
        {icon}
      </View>
      <ObsidianText accessibilityRole="header" variant="heading">
        {title}
      </ObsidianText>
      <ObsidianText selectable variant="bodySecondary">
        {description}
      </ObsidianText>
    </ObsidianSurface>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    card: {
      alignItems: 'flex-start',
      backgroundColor: palette.colors.surface,
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: palette.radius.card,
      borderWidth: 1,
      gap: palette.spacing.section,
      padding: palette.spacing.card,
    },
    emphasized: {
      backgroundColor: palette.colors.surfaceEmphasis,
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
