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

import { Obsidian } from '@/constants/theme';

const TAB_BAR_HEIGHT = 64;
const TAB_BAR_RADIUS = TAB_BAR_HEIGHT / 2;

export default function TabLayout() {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const glassAvailable = isGlassEffectAPIAvailable();

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: Obsidian.colors.background },
        headerTintColor: Obsidian.colors.text,
        headerTitleStyle: {
          color: Obsidian.colors.text,
          fontFamily: Obsidian.fonts.semibold,
          fontSize: Obsidian.type.body,
        },
        tabBarActiveTintColor: Obsidian.colors.accent,
        tabBarInactiveTintColor: Obsidian.colors.textMuted,
        tabBarShowLabel: false,
        tabBarIconStyle: styles.tabIcon,
        tabBarStyle: [
          styles.tabBar,
          { marginBottom: bottomInset + Obsidian.spacing.medium },
        ],
        tabBarBackground: () =>
          glassAvailable ? (
            <GlassView
              colorScheme="dark"
              glassEffectStyle="regular"
              style={styles.glass}
              tintColor={Obsidian.colors.raised}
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
              height={Obsidian.spacing.icon}
              width={Obsidian.spacing.icon}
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
              height={Obsidian.spacing.icon}
              width={Obsidian.spacing.icon}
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
              height={Obsidian.spacing.icon}
              width={Obsidian.spacing.icon}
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
              height={Obsidian.spacing.icon}
              width={Obsidian.spacing.icon}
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
              height={Obsidian.spacing.icon}
              width={Obsidian.spacing.icon}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: 'transparent',
    borderColor: Obsidian.colors.border,
    borderCurve: 'continuous',
    borderRadius: TAB_BAR_RADIUS,
    borderWidth: 1,
    elevation: 12,
    height: TAB_BAR_HEIGHT,
    marginHorizontal: Obsidian.spacing.card,
    overflow: 'hidden',
    paddingBottom: 0,
    paddingHorizontal: 0,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 24,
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
    backgroundColor: Obsidian.colors.surface,
  },
  tabIcon: {
    marginVertical: 'auto',
  },
});
