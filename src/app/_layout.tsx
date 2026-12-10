import { useIsRestoring } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppHeaderBrand, AppHeaderProfileButton } from '@/components/app-header';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { useAppearance, AppearanceProvider } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';
import { CACHE_BUSTER, CACHE_MAX_AGE_MS, createQueryClient } from '@/services/query-client';
import { queryPersister } from '@/services/query-persister';

export default function RootLayout() {
  const queryClient = useMemo(() => createQueryClient(), []);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister: queryPersister, buster: CACHE_BUSTER, maxAge: CACHE_MAX_AGE_MS }}
    >
      <AppearanceProvider>
        <AppNavigator />
      </AppearanceProvider>
    </PersistQueryClientProvider>
  );
}

function AppNavigator() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
    Inter_500Medium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
    Inter_600SemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
    Inter_700Bold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
  });
  const { ready, palette, isDark } = useAppearance();
  const isRestoring = useIsRestoring();
  const styles = usePaletteStyles(createLoadingStyles);

  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: palette.colors.background,
        card: palette.colors.raised,
        text: palette.colors.text,
        border: palette.colors.border,
        primary: palette.colors.accent,
        notification: palette.colors.accent,
      },
    };
  }, [isDark, palette]);

  if (fontError) {
    throw fontError;
  }

  if (!fontsLoaded || !ready || isRestoring) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator
          accessibilityLabel="Preparing the app"
          color={palette.colors.accent}
          size="large"
        />
        <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
          Preparing your settings and feed
        </ObsidianText>
      </View>
    );
  }

  function createLoadingStyles(palette: AppPalette) {
    return StyleSheet.create({
      loading: {
        alignItems: 'center',
        backgroundColor: palette.colors.background,
        flex: 1,
        gap: palette.spacing.medium,
        justifyContent: 'center',
        padding: palette.spacing.large,
      },
    });
  }

  return (
    <ThemeProvider value={navigationTheme}>
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: palette.colors.background },
          headerLeft: () => <AppHeaderBrand />,
          headerRight: () => <AppHeaderProfileButton />,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: palette.colors.background },
          headerTintColor: palette.colors.text,
          headerTitleStyle: {
            color: palette.colors.text,
            fontFamily: palette.fonts.semibold,
            fontSize: palette.type.body,
          },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="token-detail" options={{ title: 'Token details' }} />
        <Stack.Screen name="paper-preview" options={{ title: 'Paper preview' }} />
        <Stack.Screen name="tools-used" options={{ title: 'Tools used' }} />
        <Stack.Screen name="status" options={{ title: 'Status' }} />
        <Stack.Screen name="user-profile" options={{ title: 'User profile' }} />
      </Stack>
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
