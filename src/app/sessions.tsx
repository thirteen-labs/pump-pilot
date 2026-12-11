import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import { AuthPrimaryButton, AuthTextLink } from '@/components/auth-fields';
import type { AppPalette } from '@/constants/theme';
import {
  isSessionInvalidError,
  listSessions,
  revokeOtherSessions,
  revokeSession,
} from '@/features/auth/client';
import type { SessionSummary } from '@/features/auth/contracts';
import { useAuth } from '@/features/auth/auth-provider';
import { DISCOVER_DESTINATION } from '@/features/auth/navigation';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';
import { ApiError } from '@/services/data-api';

/**
 * Session management (spec 0010 AC-7/AC-8): lists devices without IP
 * or location, revokes other sessions only after confirmation, and
 * updates the list only from fresh server reads. Inline confirmation
 * panels (rather than native alerts) keep web behavior identical.
 */

const SIGN_OUT_UNCONFIRMED_COPY = 'Sign out isn’t confirmed yet. Check your connection and try again.';
const REVOKE_UNCONFIRMED_COPY = 'We couldn’t confirm that session was revoked. Refresh the list to check.';
const LOAD_ERROR_COPY = 'Couldn’t load sessions. Try again.';

function platformLabel(platform: string): string {
  switch (platform) {
    case 'android':
      return 'Android';
    case 'ios':
      return 'iOS';
    case 'web':
      return 'Web';
    default:
      return platform || 'Unknown platform';
  }
}

function formatSessionTime(iso: string | null | undefined): string {
  if (!iso) return 'Time unavailable';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  try {
    return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export default function SessionsScreen() {
  const router = useRouter();
  const auth = useAuth();
  const styles = usePaletteStyles(createStyles);
  const { palette } = useAppearance();

  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // TanStack owns the list: a failed refetch keeps the last confirmed
  // rows (marked stale below), and the cache is cleared on sign-out
  // by the root provider callback.
  const sessionsQuery = useQuery<SessionSummary[], ApiError>({
    queryKey: ['auth-sessions', auth.sessionId],
    enabled: auth.status === 'signed-in' && auth.sessionId !== null,
    retry: false,
    queryFn: async () => {
      const token = await auth.getAccessToken();
      if (!token) {
        // Soft failure (offline refresh): the provider keeps the
        // stored session, so this surfaces as a load error, not expiry.
        throw new ApiError('The server could not be reached.', 0, 'NETWORK_ERROR');
      }
      try {
        return await listSessions(token);
      } catch (error) {
        if (isSessionInvalidError(error)) {
          auth.expireSession();
        }
        throw error;
      }
    },
  });

  const sessions = sessionsQuery.data ?? null;
  const loading = sessionsQuery.isLoading;
  const loadError = sessionsQuery.isError && sessions === null ? LOAD_ERROR_COPY : null;
  const stale = sessions !== null && sessionsQuery.isError;

  const refreshSessions = async () => {
    setActionError(null);
    await queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
  };

  const withToken = async (action: (token: string) => Promise<void>): Promise<boolean> => {
    const token = await auth.getAccessToken();
    if (!token) {
      setActionError(REVOKE_UNCONFIRMED_COPY);
      return false;
    }
    try {
      await action(token);
      return true;
    } catch (error) {
      if (isSessionInvalidError(error)) {
        auth.expireSession();
      } else {
        setActionError(REVOKE_UNCONFIRMED_COPY);
      }
      return false;
    }
  };

  const confirmRevokeOne = (session: SessionSummary) => {
    setBusyAction(session.id);
    setActionError(null);
    void (async () => {
      const ok = await withToken((token) => revokeSession(token, session.id));
      setBusyAction(null);
      setConfirmRevokeId(null);
      if (ok) await refreshSessions();
    })();
  };

  const runRevokeAll = () => {
    setBusyAction('all');
    setActionError(null);
    void (async () => {
      const ok = await withToken(async (token) => {
        await revokeOtherSessions(token);
      });
      setBusyAction(null);
      setConfirmRevokeAll(false);
      if (ok) await refreshSessions();
    })();
  };

  const signOut = () => {
    setBusyAction('sign-out');
    setActionError(null);
    void (async () => {
      try {
        await auth.signOut();
        router.replace(DISCOVER_DESTINATION as Href);
      } catch {
        setActionError(SIGN_OUT_UNCONFIRMED_COPY);
      } finally {
        setBusyAction(null);
      }
    })();
  };

  const currentSessions = sessions?.filter((session) => session.current) ?? [];
  const listValid = sessions !== null && currentSessions.length === 1;
  const otherSessions = sessions?.filter((session) => !session.current) ?? [];

  return (
    <ObsidianScreen>
      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Signed-in devices
        </ObsidianText>
        {loading && sessions === null ? (
          <ObsidianSurface>
            <View style={styles.loadingRow}>
              <ActivityIndicator color={palette.colors.accent} size="small" />
              <ObsidianText variant="supporting">Loading sessions…</ObsidianText>
            </View>
          </ObsidianSurface>
        ) : sessions === null ? (
          <ObsidianSurface>
            <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
              {loadError ?? LOAD_ERROR_COPY}
            </ObsidianText>
            <AuthTextLink accessibilityLabel="Refresh sessions" label="Refresh" onPress={() => void refreshSessions()} />
          </ObsidianSurface>
        ) : !listValid ? (
          <ObsidianSurface>
            <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
              The session list looks incomplete. Refresh to check again; revoke actions are hidden until
              the list is whole.
            </ObsidianText>
            <AuthTextLink accessibilityLabel="Refresh sessions" label="Refresh" onPress={() => void refreshSessions()} />
          </ObsidianSurface>
        ) : (
          <>
            {stale ? (
              <ObsidianSurface>
                <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
                  Showing the last confirmed list. Refresh to see the latest state.
                </ObsidianText>
                <AuthTextLink accessibilityLabel="Refresh sessions" label="Refresh" onPress={() => void refreshSessions()} />
              </ObsidianSurface>
            ) : null}
            {sessions.map((session) => (
              <ObsidianSurface key={session.id}>
                <View style={styles.rowHeader}>
                  <ObsidianText accessibilityRole={session.current ? 'header' : undefined} variant="label">
                    {session.deviceName || 'Unknown device'}
                  </ObsidianText>
                  {session.current ? <ObsidianStatusLabel label="Current device" /> : null}
                </View>
                <ObsidianText variant="supporting">{platformLabel(session.platform)}</ObsidianText>
                <ObsidianText selectable variant="muted">
                  Signed in {formatSessionTime(session.createdAt)}
                </ObsidianText>
                <ObsidianText selectable variant="muted">
                  Last active {formatSessionTime(session.lastActiveAt)}
                </ObsidianText>
                {!session.current ? (
                  confirmRevokeId === session.id ? (
                    <View style={styles.confirmPanel}>
                      <ObsidianText variant="supporting">
                        Revoke {session.deviceName || 'this session'}? That device will be signed out
                        immediately.
                      </ObsidianText>
                      <View style={styles.confirmButtons}>
                        <Pressable
                          accessibilityLabel={`Confirm revoke ${session.deviceName || 'session'}`}
                          accessibilityRole="button"
                          disabled={busyAction === session.id}
                          onPress={() => confirmRevokeOne(session)}
                          style={styles.confirmButton}
                        >
                          <ObsidianText variant="label">Revoke</ObsidianText>
                        </Pressable>
                        <Pressable
                          accessibilityLabel="Cancel revoke"
                          accessibilityRole="button"
                          disabled={busyAction === session.id}
                          onPress={() => setConfirmRevokeId(null)}
                          style={styles.confirmButton}
                        >
                          <ObsidianText variant="label">Cancel</ObsidianText>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <AuthTextLink
                      accessibilityLabel={`Revoke ${session.deviceName || 'session'}`}
                      label="Revoke session"
                      onPress={() => {
                        setActionError(null);
                        setConfirmRevokeId(session.id);
                      }}
                    />
                  )
                ) : null}
              </ObsidianSurface>
            ))}
            {otherSessions.length === 0 ? (
              <ObsidianSurface>
                <ObsidianText variant="supporting">
                  No other sessions. You’re only signed in on this device.
                </ObsidianText>
              </ObsidianSurface>
            ) : confirmRevokeAll ? (
              <ObsidianSurface>
                <ObsidianText variant="supporting">
                  Sign out all other devices? This device stays signed in.
                </ObsidianText>
                <View style={styles.confirmButtons}>
                  <Pressable
                    accessibilityLabel="Confirm revoke all other sessions"
                    accessibilityRole="button"
                    disabled={busyAction === 'all'}
                    onPress={runRevokeAll}
                    style={styles.confirmButton}
                  >
                    <ObsidianText variant="label">Revoke all others</ObsidianText>
                  </Pressable>
                  <Pressable
                    accessibilityLabel="Cancel revoke all"
                    accessibilityRole="button"
                    disabled={busyAction === 'all'}
                    onPress={() => setConfirmRevokeAll(false)}
                    style={styles.confirmButton}
                  >
                    <ObsidianText variant="label">Cancel</ObsidianText>
                  </Pressable>
                </View>
              </ObsidianSurface>
            ) : (
              <AuthTextLink
                accessibilityLabel="Revoke all other sessions"
                label="Revoke all other sessions"
                onPress={() => {
                  setActionError(null);
                  setConfirmRevokeAll(true);
                }}
              />
            )}
          </>
        )}
      </View>

      {actionError ? (
        <ObsidianText accessibilityLiveRegion="assertive" style={styles.actionError} variant="supporting">
          {actionError}
        </ObsidianText>
      ) : null}

      <View style={styles.section}>
        <AuthPrimaryButton
          label="Sign out this device"
          loading={busyAction === 'sign-out'}
          onPress={signOut}
        />
      </View>
    </ObsidianScreen>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    section: {
      gap: palette.spacing.small,
    },
    sectionTitle: {
      paddingHorizontal: palette.spacing.small,
    },
    loadingRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.medium,
      minHeight: palette.spacing.touchTarget,
    },
    rowHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    confirmPanel: {
      gap: palette.spacing.small,
      paddingTop: palette.spacing.small,
    },
    confirmButtons: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    confirmButton: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
    },
    actionError: {
      color: palette.colors.error,
      fontFamily: palette.fonts.semibold,
      paddingHorizontal: palette.spacing.small,
    },
  });
}
