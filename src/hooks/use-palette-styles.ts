import { useMemo } from 'react';
import type { ImageStyle, TextStyle, ViewStyle } from 'react-native';

import type { AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';

type NamedStyles<T> = {
  [Key in keyof T]: ViewStyle | TextStyle | ImageStyle;
};

export function usePaletteStyles<T extends NamedStyles<T>>(
  createStyles: (palette: AppPalette) => T
): T {
  const { palette } = useAppearance();
  return useMemo(() => createStyles(palette), [palette, createStyles]);
}
