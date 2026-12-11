import { Link } from 'expo-router';
import {
  Bell,
  Lock,
  ShieldCheck,
  Wallet,
  WifiOff,
} from 'iconoir-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import {
  APPEARANCE_LABELS,
  APPEARANCE_MODES,
  type AppearanceMode,
} from '@/features/settings/appearance';
import { useAuth } from '@/features/auth/auth-provider';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

type SettingsRowProps = {
  icon: ReactNode;
  label: string;
  value: string;
};

function SettingsRow({ icon, label, value }: SettingsRowProps) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={styles.row}>
      <View
        aria-hidden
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

type AppearanceOptionProps = {
  mode: AppearanceMode;
  selected: boolean;
  disabled: boolean;
  onSelect: (mode: AppearanceMode) => void;
};

function AppearanceOption({
  mode,
  selected,
  disabled,
  onSelect,
}: AppearanceOptionProps) {
  const styles = usePaletteStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={APPEARANCE_LABELS[mode]}
      accessibilityRole="radio"
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => onSelect(mode)}
      style={styles.option}
    >
      <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
        {selected ? <View style={styles.radioInner} /> : null}
      </View>
      <ObsidianText variant="body">{APPEARANCE_LABELS[mode]}</ObsidianText>
    </Pressable>
  );
}

export default function SettingsScreen() {
  const styles = usePaletteStyles(createStyles);
  const { palette, mode, isSaving, readError, saveError, selectMode } = useAppearance();
  const auth = useAuth();
  const error = saveError ?? readError;

  return (
    <ObsidianScreen tabBarInset>
      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Appearance
        </ObsidianText>
        <ObsidianSurface>
          <View style={styles.optionsGrid}>
            {APPEARANCE_MODES.map((option) => (
              <AppearanceOption
                key={option}
                mode={option}
                onSelect={(next) => void selectMode(next)}
                disabled={isSaving}
                selected={mode === option}
              />
            ))}
          </View>
          {isSaving ? (
            <View style={styles.savingRow}>
              <ActivityIndicator color={palette.colors.accent} size="small" />
              <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
                Saving appearance
              </ObsidianText>
            </View>
          ) : null}
          {error ? (
            <ObsidianText
              accessibilityLiveRegion="assertive"
              style={styles.error}
              variant="supporting"
            >
              {error}
            </ObsidianText>
          ) : null}
        </ObsidianSurface>
      </View>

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
                color={palette.colors.accent}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            label="Push alerts"
            value="Provider not connected"
          />
          <View style={styles.divider} />
          <SettingsRow
            icon={
              <WifiOff
                color={palette.colors.textMuted}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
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
                color={palette.colors.accent}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            label="Wallet"
            value="No wallet connected"
          />
          <View style={styles.divider} />
          {auth.status === 'signed-in' && auth.user ? (
            <Link href="/sessions" asChild>
              <Pressable accessibilityLabel="Account sessions" accessibilityRole="link" style={styles.statusLink}>
                <View aria-hidden style={styles.rowIcon}>
                  <ShieldCheck
                    color={palette.colors.textMuted}
                    height={palette.spacing.icon}
                    width={palette.spacing.icon}
                  />
                </View>
                <View style={styles.rowContent}>
                  <ObsidianText variant="label">Account</ObsidianText>
                  <ObsidianText selectable variant="supporting">
                    {auth.user.email}
                  </ObsidianText>
                </View>
                <ObsidianText variant="label">Sessions</ObsidianText>
              </Pressable>
            </Link>
          ) : auth.status === 'hydrating' ? (
            <SettingsRow
              icon={
                <ShieldCheck
                  color={palette.colors.textMuted}
                  height={palette.spacing.icon}
                  width={palette.spacing.icon}
                />
              }
              label="Account"
              value="Checking…"
            />
          ) : (
            <Link href="/(auth)/sign-in" asChild>
              <Pressable accessibilityLabel="Sign in" accessibilityRole="link" style={styles.statusLink}>
                <View aria-hidden style={styles.rowIcon}>
                  <ShieldCheck
                    color={palette.colors.textMuted}
                    height={palette.spacing.icon}
                    width={palette.spacing.icon}
                  />
                </View>
                <View style={styles.rowContent}>
                  <ObsidianText variant="label">Account</ObsidianText>
                  <ObsidianText variant="supporting">Sign in to manage sessions</ObsidianText>
                </View>
                <ObsidianText variant="label">Sign in</ObsidianText>
              </Pressable>
            </Link>
          )}
          <View style={styles.divider} />
          <SettingsRow
            icon={
              <Lock
                color={palette.colors.textMuted}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            label="Data storage"
            value="No trading data stored"
          />
        </ObsidianSurface>
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Service
        </ObsidianText>
        <ObsidianSurface>
          <Link href="/status" asChild>
            <Pressable accessibilityRole="link" style={styles.statusLink}>
              <View style={styles.rowContent}>
                <ObsidianText variant="label">Status</ObsidianText>
                <ObsidianText variant="supporting">
                  Server, network, and activity health
                </ObsidianText>
              </View>
              <ObsidianText variant="label">View</ObsidianText>
            </Pressable>
          </Link>
        </ObsidianSurface>
      </View>

      <View style={styles.footer}>
        <ObsidianText variant="muted">Pump Pilot</ObsidianText>
        <ObsidianText selectable variant="muted">
          Version 1.0.0
        </ObsidianText>
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          About App
        </ObsidianText>
        <ObsidianSurface>
          <ObsidianText variant="bodySecondary">
            Market API: GET /api/tokens
          </ObsidianText>
          <ObsidianText selectable variant="bodySecondary">
            Token details: GET /api/tokens/:mint
          </ObsidianText>
          <ObsidianText variant="bodySecondary">Solana RPC provider</ObsidianText>
          <View style={styles.divider} />
          <Link href="/tools-used" asChild>
            <Pressable accessibilityRole="link" style={styles.toolLink}>
              <ObsidianText variant="label">Tools used</ObsidianText>
            </Pressable>
          </Link>
        </ObsidianSurface>
      </View>
    </ObsidianScreen>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    statusRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    section: {
      gap: palette.spacing.small,
    },
    sectionTitle: {
      paddingHorizontal: palette.spacing.small,
    },
    optionsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    option: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.medium,
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
      width: '50%',
    },
    savingRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.small,
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    error: {
      color: palette.colors.error,
      paddingHorizontal: palette.spacing.small,
    },
    radioOuter: {
      alignItems: 'center',
      borderColor: palette.colors.border,
      borderRadius: 999,
      borderWidth: 2,
      height: 20,
      justifyContent: 'center',
      width: 20,
    },
    radioOuterSelected: {
      borderColor: palette.colors.accent,
    },
    radioInner: {
      backgroundColor: palette.colors.accent,
      borderRadius: 999,
      height: 10,
      width: 10,
    },
    statusLink: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.medium,
      minHeight: palette.spacing.touchTarget,
    },
    toolLink: {
      alignSelf: 'flex-end',
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
    },
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.medium,
    },
    rowIcon: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: palette.radius.card,
      borderWidth: 1,
      height: palette.spacing.touchTarget,
      justifyContent: 'center',
      width: palette.spacing.touchTarget,
    },
    rowContent: {
      flex: 1,
      gap: palette.spacing.small,
    },
    divider: {
      backgroundColor: palette.colors.border,
      height: 1,
    },
    footer: {
      alignItems: 'center',
      gap: palette.spacing.small,
      paddingTop: palette.spacing.small,
    },
  });
}
