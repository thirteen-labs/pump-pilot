import type { ReactNode } from 'react';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { KeyboardTypeOptions } from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

/**
 * Shared building blocks for the auth screens (spec 0010): one field
 * style, one primary action, ≥48dp targets, accessible show/hide for
 * password fields. Field errors render under the field; screens own
 * the copy (always generic where account existence is concerned).
 */

type AuthFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  autoComplete?: 'email' | 'password' | 'new-password' | 'off';
  secure?: boolean;
  error?: string | null;
  hint?: string | null;
  editable?: boolean;
  onSubmitEditing?: () => void;
};

export function AuthField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoComplete,
  secure = false,
  error,
  hint,
  editable = true,
  onSubmitEditing,
}: AuthFieldProps) {
  const styles = usePaletteStyles(createStyles);
  const { palette } = useAppearance();
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.field}>
      <ObsidianText variant="label">{label}</ObsidianText>
      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoComplete={autoComplete}
          autoCorrect={false}
          editable={editable}
          keyboardType={keyboardType}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          placeholder={placeholder}
          placeholderTextColor={palette.colors.textMuted}
          returnKeyType="done"
          secureTextEntry={secure && !visible}
          style={styles.input}
          value={value}
        />
        {secure ? (
          <Pressable
            accessibilityLabel={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            accessibilityRole="button"
            hitSlop={4}
            onPress={() => setVisible((current) => !current)}
            style={styles.visibilityToggle}
          >
            <ObsidianText variant="label">{visible ? 'Hide' : 'Show'}</ObsidianText>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <ObsidianText accessibilityLiveRegion="polite" style={styles.errorText} variant="supporting">
          {error}
        </ObsidianText>
      ) : hint ? (
        <ObsidianText variant="muted">{hint}</ObsidianText>
      ) : null}
    </View>
  );
}

type AuthPrimaryButtonProps = {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
};

export function AuthPrimaryButton({ label, onPress, loading = false, disabled = false }: AuthPrimaryButtonProps) {
  const styles = usePaletteStyles(createStyles);
  const { palette } = useAppearance();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        pressed && styles.primaryButtonPressed,
        (disabled || loading) && styles.primaryButtonDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.colors.onAccent} size="small" />
      ) : (
        <ObsidianText style={styles.primaryButtonLabel} variant="label">
          {label}
        </ObsidianText>
      )}
    </Pressable>
  );
}

type AuthTextLinkProps = {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
};

export function AuthTextLink({ label, onPress, accessibilityLabel }: AuthTextLinkProps) {
  const styles = usePaletteStyles(createStyles);
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="link"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.textLink, pressed && styles.textLinkPressed]}
    >
      <ObsidianText variant="label">{label}</ObsidianText>
    </Pressable>
  );
}

export function AuthScreenShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const styles = usePaletteStyles(createStyles);
  return (
    <ObsidianScreen>
      <View style={styles.shellHeader}>
        <ObsidianText variant="label">Pump Pilot</ObsidianText>
      </View>
      <ObsidianSurface emphasized>
        <ObsidianText accessibilityRole="header" variant="heading">
          {title}
        </ObsidianText>
        {intro ? <ObsidianText variant="supporting">{intro}</ObsidianText> : null}
        <View style={styles.shellBody}>{children}</View>
      </ObsidianSurface>
    </ObsidianScreen>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    shellHeader: {
      alignItems: 'flex-start',
      paddingHorizontal: palette.spacing.small,
    },
    shellBody: {
      gap: palette.spacing.medium,
    },
    field: {
      gap: palette.spacing.small,
    },
    inputRow: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      minHeight: palette.spacing.touchTarget,
    },
    input: {
      color: palette.colors.text,
      flex: 1,
      fontFamily: palette.fonts.regular,
      fontSize: palette.type.body,
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
      paddingVertical: palette.spacing.small,
    },
    visibilityToggle: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      minWidth: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    errorText: {
      color: palette.colors.error,
      fontFamily: palette.fonts.semibold,
    },
    primaryButton: {
      alignItems: 'center',
      backgroundColor: palette.colors.accent,
      borderRadius: palette.radius.card,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
      paddingVertical: palette.spacing.small,
    },
    primaryButtonPressed: {
      opacity: 0.85,
    },
    primaryButtonDisabled: {
      opacity: 0.6,
    },
    primaryButtonLabel: {
      color: palette.colors.onAccent,
    },
    textLink: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    textLinkPressed: {
      opacity: 0.7,
    },
  });
}
