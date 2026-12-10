import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { ObsidianText } from '@/components/obsidian-text';
import { AuthField, AuthPrimaryButton, AuthScreenShell } from '@/components/auth-fields';
import {
  INVALID_RESET_LINK_COPY,
  authErrorMessage,
  completePasswordReset,
  consumePasswordReset,
  isInvalidResetTokenError,
  validatePasswordConfirmation,
  validatePasswordPresent,
  type ResetLinkState,
} from '@/features/auth/client';
import { useAuth } from '@/features/auth/auth-provider';

type ScreenState = 'checking' | ResetLinkState;

/**
 * Reset form (spec 0010 AC-4). The token lives only in auth-service
 * memory: if it arrived as a route parameter (web fallback or the
 * /auth/reset landing), it is moved into memory and stripped from
 * the route immediately, then validated without being consumed.
 */
export default function ResetPasswordScreen() {
  const router = useRouter();
  const auth = useAuth();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const [linkState, setLinkState] = useState<ScreenState>('checking');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const consumedForRef = useRef<string | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);

  const urlToken = Array.isArray(params.token) ? params.token[0] : params.token;

  // Move a URL token into memory and strip it from the route at once.
  useEffect(() => {
    if (urlToken && urlToken !== auth.resetToken) {
      auth.setResetToken(urlToken);
      router.replace('/(auth)/reset-password');
    }
    // Runs when the landing route hands us a token; auth.resetToken is
    // read through the ref-like latest value on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlToken]);

  const token = auth.resetToken;

  useEffect(() => {
    if (!token) return;
    if (consumedForRef.current === token) return;
    consumedForRef.current = token;
    let active = true;
    void (async () => {
      try {
        const state = await consumePasswordReset(token);
        if (active) setLinkState(state);
      } catch (error) {
        if (!active) return;
        setFormError(authErrorMessage(error));
        // Only a dead token ends the flow. A network failure may hit a
        // perfectly valid link, so stay on the checking state with a
        // retry instead of declaring the link invalid.
        if (isInvalidResetTokenError(error)) {
          setLinkState('invalid');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [token, checkAttempt]);

  const goToRecovery = () => router.replace('/(auth)/recover-account');

  if (!token) {
    return (
      <AuthScreenShell title="Reset password">
        <ObsidianText variant="bodySecondary">
          Open the reset link from your email to continue. The link is single-use and expires after 30
          minutes.
        </ObsidianText>
        <AuthPrimaryButton label="Request a reset link" onPress={goToRecovery} />
      </AuthScreenShell>
    );
  }

  if (linkState === 'checking') {
    return (
      <AuthScreenShell title="Reset password">
        <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
          Checking your reset link…
        </ObsidianText>
        {formError ? (
          <>
            <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
              {formError}
            </ObsidianText>
            <AuthPrimaryButton
              label="Try again"
              onPress={() => {
                consumedForRef.current = null;
                setFormError(null);
                setCheckAttempt((attempt) => attempt + 1);
              }}
            />
          </>
        ) : null}
      </AuthScreenShell>
    );
  }

  if (linkState === 'invalid' || linkState === 'expired') {
    return (
      <AuthScreenShell title="Reset link problem">
        <ObsidianText accessibilityLiveRegion="polite" variant="bodySecondary">
          {formError ?? INVALID_RESET_LINK_COPY}
        </ObsidianText>
        <AuthPrimaryButton label="Request a new reset link" onPress={goToRecovery} />
      </AuthScreenShell>
    );
  }

  const submit = () => {
    const passwordProblem = validatePasswordPresent(newPassword);
    const confirmationProblem =
      validatePasswordPresent(confirmation) === null && newPassword.length > 0
        ? validatePasswordConfirmation(newPassword, confirmation)
        : validatePasswordPresent(confirmation);
    setPasswordError(passwordProblem);
    setConfirmationError(confirmationProblem);
    setFormError(null);
    if (passwordProblem || confirmationProblem || submitting) return;

    setSubmitting(true);
    void (async () => {
      try {
        await completePasswordReset(token, newPassword);
        auth.clearResetFlow();
        auth.showNotice('password-updated');
        // Success returns to sign in; no session is created (AC-4).
        router.replace('/(auth)/sign-in');
      } catch (error) {
        setFormError(authErrorMessage(error));
        // The server checks password policy before consuming the token,
        // so validation, rate limit, and network failures leave the
        // link valid: stay on the form so the user can correct and
        // resubmit. Only a dead token ends the flow.
        if (isInvalidResetTokenError(error)) {
          setLinkState('invalid');
        }
      } finally {
        setSubmitting(false);
      }
    })();
  };

  return (
    <AuthScreenShell title="Set a new password" intro="Choose a new password for your account.">
      <AuthField
        autoComplete="new-password"
        error={passwordError}
        hint="At least 8 characters. The server checks the final policy."
        label="New password"
        onChangeText={(value) => {
          setNewPassword(value);
          setPasswordError(null);
        }}
        placeholder="Choose a new password"
        secure
        value={newPassword}
      />
      <AuthField
        autoComplete="new-password"
        error={confirmationError}
        label="Confirm new password"
        onChangeText={(value) => {
          setConfirmation(value);
          setConfirmationError(null);
        }}
        onSubmitEditing={submit}
        placeholder="Repeat your new password"
        secure
        value={confirmation}
      />
      {formError ? (
        <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
          {formError}
        </ObsidianText>
      ) : null}
      <AuthPrimaryButton label="Update password" loading={submitting} onPress={submit} />
    </AuthScreenShell>
  );
}
