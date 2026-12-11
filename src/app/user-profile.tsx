import { UserCircle } from 'iconoir-react-native';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianScreenHeading } from '@/components/obsidian-screen-heading';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

/**
 * Profile view over the signed-in session (spec 0017 user shape): email,
 * verification state and account id. The provider is the only source —
 * no token, storage or new endpoint is touched here.
 */
export default function UserProfileScreen() {
  const { status, user } = useAuth();
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);

  if (status === 'hydrating') {
    return (
      <ObsidianScreen>
        <ObsidianSurface>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={palette.colors.accent} size="small" />
            <ObsidianText variant="supporting">Loading your profile…</ObsidianText>
          </View>
        </ObsidianSurface>
      </ObsidianScreen>
    );
  }

  if (status !== 'signed-in' || !user) {
    return (
      <ObsidianScreen>
        <ObsidianScreenHeading
          description="Account details appear here after you sign in."
          title="Your profile"
        />
        <EmptyStateCard
          description="No profile data is stored on this device while you are signed out."
          icon={
            <UserCircle
              color={palette.colors.accent}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          }
          title="Sign in to see your profile"
        />
        <ObsidianActionLink href="/(auth)/sign-in" label="Sign in" />
      </ObsidianScreen>
    );
  }

  const verified = Boolean(user.emailVerifiedAt);

  return (
    <ObsidianScreen>
      <ObsidianScreenHeading
        description="Details from your signed-in account."
        title="Your profile"
      />

      <ObsidianSurface emphasized>
        <View style={styles.identity}>
          <View aria-hidden style={styles.avatar}>
            <UserCircle
              color={palette.colors.accent}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          </View>
          <View style={styles.identityCopy}>
            <ObsidianText selectable variant="label">
              {user.email}
            </ObsidianText>
            <ObsidianStatusLabel
              label={verified ? 'Email verified' : 'Email not verified'}
              tone={verified ? 'primary' : 'secondary'}
            />
          </View>
        </View>
      </ObsidianSurface>

      <ObsidianSurface>
        <View style={styles.rows}>
          <ProfileRow
            fullValue={user.id}
            label="Account ID"
            value={shortenId(user.id)}
          />
          <ProfileRow
            label="Email verified"
            value={verified ? formatDate(user.emailVerifiedAt) : 'Not verified'}
          />
        </View>
      </ObsidianSurface>

      <ObsidianActionLink href="/sessions" label="Manage sessions" />
      <ObsidianActionLink href="/(tabs)/settings" label="Settings" />
    </ObsidianScreen>
  );
}

function ProfileRow({
  label,
  value,
  fullValue,
}: {
  label: string;
  value: string;
  fullValue?: string;
}) {
  const styles = usePaletteStyles(createStyles);
  return (
    <View style={styles.row}>
      <ObsidianText style={styles.rowLabel} variant="muted">
        {label}
      </ObsidianText>
      <ObsidianText
        accessibilityLabel={fullValue ? `${label}: ${fullValue}` : undefined}
        selectable
        style={styles.rowValue}
        variant="supporting"
      >
        {value}
      </ObsidianText>
    </View>
  );
}

function shortenId(id: string): string {
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Not verified';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString();
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    loadingRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.small,
      minHeight: palette.spacing.touchTarget,
    },
    identity: {
      alignItems: 'center',
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.medium,
    },
    avatar: {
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
    identityCopy: {
      flex: 1,
      gap: palette.spacing.small,
      minWidth: 0,
    },
    rows: {
      alignSelf: 'stretch',
      gap: palette.spacing.medium,
    },
    row: {
      alignItems: 'center',
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    rowLabel: {
      flexShrink: 0,
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
    },
  });
}
