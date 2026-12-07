import { Text, type TextProps } from 'react-native';

import type { AppPalette } from '@/constants/theme';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

export type ObsidianTextVariant =
  | 'heading'
  | 'body'
  | 'bodySecondary'
  | 'supporting'
  | 'label'
  | 'muted';

type ObsidianTextProps = TextProps & {
  variant?: ObsidianTextVariant;
};

export function ObsidianText({
  style,
  variant = 'body',
  ...props
}: ObsidianTextProps) {
  const styles = usePaletteStyles(createStyles);
  return <Text {...props} style={[styles[variant], style]} />;
}

function createStyles(palette: AppPalette) {
  return {
    heading: {
      color: palette.colors.text,
      fontFamily: palette.fonts.semibold,
      fontSize: palette.type.title,
      lineHeight: palette.type.title + palette.spacing.small,
    },
    body: {
      color: palette.colors.text,
      fontFamily: palette.fonts.regular,
      fontSize: palette.type.body,
      lineHeight: palette.type.body + palette.spacing.medium,
    },
    bodySecondary: {
      color: palette.colors.textSecondary,
      fontFamily: palette.fonts.regular,
      fontSize: palette.type.body,
      lineHeight: palette.type.body + palette.spacing.medium,
    },
    supporting: {
      color: palette.colors.textSecondary,
      fontFamily: palette.fonts.regular,
      fontSize: palette.type.supporting,
      lineHeight: palette.type.supporting + palette.spacing.small,
    },
    label: {
      color: palette.colors.text,
      fontFamily: palette.fonts.semibold,
      fontSize: palette.type.supporting,
      lineHeight: palette.type.supporting + palette.spacing.small,
    },
    muted: {
      color: palette.colors.textMuted,
      fontFamily: palette.fonts.medium,
      fontSize: palette.type.supporting,
      lineHeight: palette.type.supporting + palette.spacing.small,
    },
  };
}
