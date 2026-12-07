import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { Obsidian } from '@/constants/theme';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
    Inter_500Medium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
    Inter_600SemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
    Inter_700Bold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
  });

  if (fontError) {
    throw fontError;
  }

  if (!fontsLoaded) {
    return null;
  }

  return (
    <ThemeProvider value={DarkTheme}>
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: Obsidian.colors.background },
          headerShadowVisible: false,
          headerStyle: { backgroundColor: Obsidian.colors.background },
          headerTintColor: Obsidian.colors.text,
          headerTitleStyle: {
            color: Obsidian.colors.text,
            fontFamily: Obsidian.fonts.semibold,
            fontSize: Obsidian.type.body,
          },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="token-detail" options={{ title: 'Token details' }} />
        <Stack.Screen name="paper-preview" options={{ title: 'Paper preview' }} />
      </Stack>
      <StatusBar style="light" />
    </ThemeProvider>
  );
}
