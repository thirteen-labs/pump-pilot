import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import {
  Coins,
  HomeSimple,
  Search,
  Settings as SettingsIcon,
  Sparks,
} from 'iconoir-react-native';
import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppHeaderBrand, AppHeaderProfileButton } from '@/components/app-header';
import { TabBarHeight, TabBarMaxWidth, type AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

const TAB_BAR_RADIUS = TabBarHeight / 2;

export default function TabLayout() {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const glassAvailable = isGlassEffectAPIAvailable();
  const { palette, isDark } = useAppearance();
  const styles = usePaletteStyles(createStyles);

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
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
        tabBarActiveTintColor: palette.colors.accent,
        tabBarInactiveTintColor: palette.colors.textMuted,
        tabBarShowLabel: true,
        tabBarLabelStyle: styles.tabLabel,
        tabBarStyle: [
          styles.tabBar,
          { marginBottom: bottomInset + palette.spacing.medium },
        ],
        tabBarBackground: () =>
          glassAvailable ? (
            <GlassView
              colorScheme={isDark ? 'dark' : 'light'}
              glassEffectStyle="regular"
              style={styles.glass}
              tintColor={palette.colors.raised}
            />
          ) : (
            <View style={[styles.glass, styles.glassFallback]} />
          ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home',
          tabBarIcon: ({ color }) => (
            <HomeSimple
              color={color}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: 'Discover',
          tabBarAccessibilityLabel: 'Discover',
          tabBarIcon: ({ color }) => (
            <Search
              color={color}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="ai-bot"
        options={{
          title: 'AI Bot',
          tabBarAccessibilityLabel: 'AI Bot',
          tabBarIcon: ({ color }) => (
            <Sparks
              color={color}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="portfolio"
        options={{
          title: 'Portfolio',
          tabBarAccessibilityLabel: 'Portfolio',
          tabBarIcon: ({ color }) => (
            <Coins
              color={color}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarAccessibilityLabel: 'Settings',
          tabBarIcon: ({ color }) => (
            <SettingsIcon
              color={color}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          ),
        }}
      />
    </Tabs>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    tabBar: {
      alignSelf: 'center',
      backgroundColor: 'transparent',
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: TAB_BAR_RADIUS,
      borderWidth: 1,
      height: TabBarHeight,
      marginHorizontal: palette.spacing.card,
      maxWidth: TabBarMaxWidth,
      overflow: 'hidden',
      paddingBottom: palette.spacing.small,
      paddingHorizontal: 0,
      paddingTop: palette.spacing.small,
    },
    glass: {
      bottom: 0,
      borderCurve: 'continuous',
      borderRadius: TAB_BAR_RADIUS,
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    glassFallback: {
      backgroundColor: palette.colors.surface,
    },
    tabLabel: {
      fontFamily: palette.fonts.semibold,
      fontSize: palette.type.label,
      marginTop: palette.spacing.small / 2,
    },
  });
}
