import { Sparks } from 'iconoir-react-native';
import { StyleSheet, View } from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import { Obsidian } from '@/constants/theme';

export default function AiBotScreen() {
  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label="Paused" />
          <ObsidianStatusLabel label="Paper mode" tone="secondary" />
        </View>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.icon}
        >
          <Sparks
            color={Obsidian.colors.accent}
            height={Obsidian.spacing.icon}
            width={Obsidian.spacing.icon}
          />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          Bot controls are not available yet.
        </ObsidianText>
      </ObsidianSurface>
    </ObsidianScreen>
  );
}

const styles = StyleSheet.create({
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Obsidian.spacing.small,
  },
  icon: {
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
});
