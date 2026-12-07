import type { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import { Obsidian } from '@/constants/theme';

type SurfaceCardProps = PropsWithChildren<{
  emphasized?: boolean;
}>;

export function ObsidianSurface({
  children,
  emphasized = false,
}: SurfaceCardProps) {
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

const styles = StyleSheet.create({
  card: {
    alignItems: 'flex-start',
    backgroundColor: Obsidian.colors.surface,
    borderColor: Obsidian.colors.border,
    borderCurve: 'continuous',
    borderRadius: Obsidian.radius.card,
    borderWidth: 1,
    gap: Obsidian.spacing.section,
    padding: Obsidian.spacing.card,
  },
  emphasized: {
    backgroundColor: Obsidian.colors.surfaceEmphasis,
  },
  icon: {
    alignItems: 'center',
    backgroundColor: Obsidian.colors.raised,
    borderColor: Obsidian.colors.border,
    borderCurve: 'continuous',
    borderRadius: Obsidian.radius.card,
    borderWidth: 1,
    height: Obsidian.spacing.touchTarget,
    justifyContent: 'center',
    width: Obsidian.spacing.touchTarget,
  },
});
