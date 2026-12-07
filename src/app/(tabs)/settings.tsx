import {
  Bell,
  Lock,
  ShieldCheck,
  Wallet,
  WifiOff,
} from 'iconoir-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import { Obsidian } from '@/constants/theme';

type SettingsRowProps = {
  icon: ReactNode;
  label: string;
  value: string;
};

function SettingsRow({ icon, label, value }: SettingsRowProps) {
  return (
    <View style={styles.row}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.rowIcon}
      >
        {icon}
      </View>
      <View style={styles.rowContent}>
        <ObsidianText variant="label">{label}</ObsidianText>
        <ObsidianText selectable variant="supporting">
          {value}
        </ObsidianText>
      </View>
    </View>
  );
}

export default function SettingsScreen() {
  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label="Paper mode" />
          <ObsidianStatusLabel label="Live locked" tone="secondary" />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          Trading access
        </ObsidianText>
        <ObsidianText selectable variant="bodySecondary">
          Live trading and wallet authorization are not connected yet.
        </ObsidianText>
      </ObsidianSurface>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Alerts
        </ObsidianText>
        <ObsidianSurface>
          <SettingsRow
            icon={
              <Bell
                color={Obsidian.colors.accent}
                height={Obsidian.spacing.icon}
                width={Obsidian.spacing.icon}
              />
            }
            label="Push alerts"
            value="Provider not connected"
          />
          <View style={styles.divider} />
          <SettingsRow
            icon={
              <WifiOff
                color={Obsidian.colors.textMuted}
                height={Obsidian.spacing.icon}
                width={Obsidian.spacing.icon}
              />
            }
            label="Risk notifications"
            value="Unavailable in paper mode"
          />
        </ObsidianSurface>
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Privacy and security
        </ObsidianText>
        <ObsidianSurface>
          <SettingsRow
            icon={
              <Wallet
                color={Obsidian.colors.accent}
                height={Obsidian.spacing.icon}
                width={Obsidian.spacing.icon}
              />
            }
            label="Wallet"
            value="No wallet connected"
          />
          <View style={styles.divider} />
          <SettingsRow
            icon={
              <ShieldCheck
                color={Obsidian.colors.textMuted}
                height={Obsidian.spacing.icon}
                width={Obsidian.spacing.icon}
              />
            }
            label="Account"
            value="Authentication not configured"
          />
          <View style={styles.divider} />
          <SettingsRow
            icon={
              <Lock
                color={Obsidian.colors.textMuted}
                height={Obsidian.spacing.icon}
                width={Obsidian.spacing.icon}
              />
            }
            label="Data storage"
            value="No trading data stored"
          />
        </ObsidianSurface>
      </View>

      <View style={styles.footer}>
        <ObsidianText variant="muted">Pump Pilot</ObsidianText>
        <ObsidianText selectable variant="muted">
          Version 1.0.0
        </ObsidianText>
      </View>
    </ObsidianScreen>
  );
}

const styles = StyleSheet.create({
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Obsidian.spacing.small,
  },
  section: {
    gap: Obsidian.spacing.small,
  },
  sectionTitle: {
    paddingHorizontal: Obsidian.spacing.small,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Obsidian.spacing.medium,
  },
  rowIcon: {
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
  rowContent: {
    flex: 1,
    gap: Obsidian.spacing.small,
  },
  divider: {
    backgroundColor: Obsidian.colors.border,
    height: 1,
  },
  footer: {
    alignItems: 'center',
    gap: Obsidian.spacing.small,
    paddingTop: Obsidian.spacing.small,
  },
});
