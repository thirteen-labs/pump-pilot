import { StyleSheet, Text, type TextProps } from 'react-native';

import { Obsidian } from '@/constants/theme';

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
  return <Text {...props} style={[styles[variant], style]} />;
}

const styles = StyleSheet.create({
  heading: {
    color: Obsidian.colors.text,
    fontFamily: Obsidian.fonts.semibold,
    fontSize: Obsidian.type.title,
    lineHeight: Obsidian.type.title + Obsidian.spacing.small,
  },
  body: {
    color: Obsidian.colors.text,
    fontFamily: Obsidian.fonts.regular,
    fontSize: Obsidian.type.body,
    lineHeight: Obsidian.type.body + Obsidian.spacing.medium,
  },
  bodySecondary: {
    color: Obsidian.colors.textSecondary,
    fontFamily: Obsidian.fonts.regular,
    fontSize: Obsidian.type.body,
    lineHeight: Obsidian.type.body + Obsidian.spacing.medium,
  },
  supporting: {
    color: Obsidian.colors.textSecondary,
    fontFamily: Obsidian.fonts.regular,
    fontSize: Obsidian.type.supporting,
    lineHeight: Obsidian.type.supporting + Obsidian.spacing.small,
  },
  label: {
    color: Obsidian.colors.text,
    fontFamily: Obsidian.fonts.semibold,
    fontSize: Obsidian.type.supporting,
    lineHeight: Obsidian.type.supporting + Obsidian.spacing.small,
  },
  muted: {
    color: Obsidian.colors.textMuted,
    fontFamily: Obsidian.fonts.medium,
    fontSize: Obsidian.type.supporting,
    lineHeight: Obsidian.type.supporting + Obsidian.spacing.small,
  },
});
