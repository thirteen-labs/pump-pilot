import * as SystemUI from 'expo-system-ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Appearance, Platform } from 'react-native';

import { Palettes, type AppPalette } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useHydrated } from '@/hooks/use-hydrated';

import {
  APPEARANCE_READ_ERROR,
  APPEARANCE_SAVE_ERROR,
  readAppearanceMode,
  saveAppearanceMode,
  type AppearanceMode,
} from './appearance';
import { appearanceStore } from './appearance-storage';

type AppearanceContextValue = {
  mode: AppearanceMode;
  palette: AppPalette;
  isDark: boolean;
  ready: boolean;
  isSaving: boolean;
  readError: string | null;
  saveError: string | null;
  selectMode: (mode: AppearanceMode) => Promise<void>;
};

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const deviceScheme = useColorScheme();
  const [mode, setMode] = useState<AppearanceMode>('default');
  const [ready, setReady] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    let active = true;
    void readAppearanceMode(appearanceStore).then((result) => {
      if (!active) {
        return;
      }
      setMode(result.mode);
      setReadError(result.failed ? APPEARANCE_READ_ERROR : null);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [hydrated]);

  const palette = useMemo<AppPalette>(() => {
    if (mode === 'system') {
      return deviceScheme === 'dark' ? Palettes.dark : Palettes.light;
    }
    return Palettes[mode];
  }, [mode, deviceScheme]);

  const isDark =
    mode === 'default' ||
    mode === 'dark' ||
    (mode === 'system' && deviceScheme === 'dark');

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    try {
      Appearance.setColorScheme(mode === 'system' ? 'auto' : isDark ? 'dark' : 'light');
    } catch (error) {
      console.error('Unable to apply the native appearance mode.', error);
    }
  }, [mode, isDark]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(palette.colors.background).catch((error: unknown) => {
      console.error('Unable to update the root background color.', error);
    });
  }, [palette]);

  const selectMode = useCallback(async (next: AppearanceMode) => {
    if (savingRef.current || next === mode) {
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    try {
      const saved = await saveAppearanceMode(appearanceStore, next);
      if (!saved) {
        setSaveError(APPEARANCE_SAVE_ERROR);
        return;
      }
      setSaveError(null);
      setReadError(null);
      setMode(next);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [mode]);

  const value = useMemo(
    () => ({
      mode,
      palette,
      isDark,
      ready,
      isSaving,
      readError,
      saveError,
      selectMode,
    }),
    [mode, palette, isDark, ready, isSaving, readError, saveError, selectMode]
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) {
    throw new Error('useAppearance must be used inside AppearanceProvider');
  }
  return value;
}
