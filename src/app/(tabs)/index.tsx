import { HomeSimple, Search } from 'iconoir-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreenHeading } from '@/components/obsidian-screen-heading';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { Obsidian } from '@/constants/theme';

export default function HomeScreen() {
  return (
    <ObsidianScreen>
      <View style={styles.brand}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.brandMark}
        >
          <HomeSimple
            color={Obsidian.colors.accent}
            height={Obsidian.spacing.icon}
            width={Obsidian.spacing.icon}
          />
        </View>
        <Text style={styles.brandName}>PUMP PILOT AI</Text>
      </View>
      <ObsidianScreenHeading title="Your trading starts here." />
      <EmptyStateCard
        description="Market data is not connected yet."
        icon={
          <Search
            color={Obsidian.colors.accent}
            height={Obsidian.spacing.icon}
            width={Obsidian.spacing.icon}
          />
        }
        title="Market status"
      />
      <ObsidianActionLink href="/(tabs)/discover" label="Explore Discover" />
    </ObsidianScreen>
  );
}

const styles = StyleSheet.create({
  brand: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Obsidian.spacing.small,
  },
  brandMark: {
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
  brandName: {
    color: Obsidian.colors.accent,
    fontFamily: Obsidian.fonts.bold,
    fontSize: Obsidian.type.label,
    letterSpacing: 1.2,
  },
});
