/**
 * App theme tokens.
 * Dark mode uses Palette A (neon/lime, dark-first). Light mode uses Palette B (blue/trust).
 * The Obsidian tokens below are the primary design system for the current dark UI.
 */

import { Platform } from 'react-native';

/** Palette A - dark mode (recommended): neutral graphite + lime accent. */
export const PaletteA = {
  background: '#0A0A0A',
  muted: '#6F7780',
  textSecondary: '#C9D0D6',
  accent: '#C7FF2E',
  text: '#F7F7F1',
} as const;

/** Palette B - light mode (recommended): deep blue + soft light surface. */
export const PaletteB = {
  accent: '#3B46F2',
  accentStrong: '#2635D9',
  background: '#F7F8FC',
  textSecondary: '#1B2452',
  text: '#111111',
} as const;

export const Colors = {
  light: {
    text: PaletteB.text,
    background: PaletteB.background,
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E7E9F8',
    textSecondary: PaletteB.textSecondary,
    textMuted: '#5A6480',
    accent: PaletteB.accentStrong,
    accentSoft: PaletteB.accent,
    accentText: PaletteB.background,
    border: '#D7DBEB',
    link: PaletteB.accentStrong,
  },
  dark: {
    text: PaletteA.text,
    background: PaletteA.background,
    backgroundElement: '#171717',
    backgroundSelected: '#202020',
    textSecondary: PaletteA.textSecondary,
    textMuted: PaletteA.muted,
    accent: PaletteA.accent,
    accentSoft: '#D8FF6A',
    accentText: PaletteA.background,
    border: '#2C2C2C',
    link: PaletteA.accent,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Obsidian = {
  colors: {
    background: '#080B12',
    raised: '#0D121C',
    surface: 'rgba(20, 29, 42, 0.88)',
    surfaceEmphasis: 'rgba(27, 41, 57, 0.92)',
    accent: '#00D9FF',
    lime: '#B6FF3B',
    text: '#F4F7FB',
    textSecondary: '#B8C4D4',
    textMuted: '#94A3B8',
    border: 'rgba(113, 128, 150, 0.18)',
  },
  fonts: {
    regular: 'Inter_400Regular',
    medium: 'Inter_500Medium',
    semibold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
  },
  spacing: {
    screen: 20,
    small: 8,
    medium: 12,
    card: 16,
    section: 16,
    large: 24,
    icon: 24,
    iconSmall: 14,
    touchTarget: 48,
  },
  radius: {
    card: 16,
    status: 999,
  },
  type: {
    title: 24,
    body: 16,
    supporting: 14,
    label: 12,
  },
} as const;

type ThemeColors = { readonly [K in keyof typeof Colors.dark]: string };

export type AppPalette = {
  colors: { [K in keyof typeof Obsidian.colors]: string } & {
    onAccent: string;
    selection: string;
  };
  fonts: typeof Obsidian.fonts;
  spacing: typeof Obsidian.spacing;
  radius: typeof Obsidian.radius;
  type: typeof Obsidian.type;
};

function paletteFromColors(
  colors: ThemeColors,
  onAccent: string,
  selection: string
): AppPalette {
  return {
    ...Obsidian,
    colors: {
      background: colors.background,
      raised: colors.backgroundElement,
      surface: colors.backgroundElement,
      surfaceEmphasis: colors.backgroundSelected,
      accent: colors.accent,
      lime: colors.accentSoft,
      text: colors.text,
      textSecondary: colors.textSecondary,
      textMuted: colors.textMuted,
      border: colors.border,
      onAccent,
      selection,
    },
  };
}

/** Default keeps the Obsidian look. Dark and Light use the shared Colors tokens. */
export const Palettes: Record<'default' | 'dark' | 'light', AppPalette> = {
  default: {
    ...Obsidian,
    colors: {
      ...Obsidian.colors,
      onAccent: Obsidian.colors.background,
      selection: Obsidian.colors.raised,
    },
  },
  dark: paletteFromColors(Colors.dark, Colors.dark.background, Colors.dark.backgroundSelected),
  light: paletteFromColors(Colors.light, Colors.light.text, Colors.light.backgroundSelected),
};

/** Content is capped on wide screens so lines stay readable on tablets and desktop. */
export const MaxContentWidth = 800;

/** Floating tab bar geometry, shared by the navigator and screen content clearance. */
export const TabBarHeight = 64;
export const TabBarMaxWidth = 420;
