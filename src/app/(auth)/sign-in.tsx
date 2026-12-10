import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import { AuthField, AuthPrimaryButton, AuthScreenShell, AuthTextLink } from '@/components/auth-fields';
import { ApiError, isOfflineError } from '@/services/data-api';
import {
  authErrorMessage,
  isRateLimitError,
  signIn,
  validateEmail,
  validatePasswordPresent,
} from '@/features/auth/client';
import { useAuth, type AuthNotice } from '@/features/auth/auth-provider';
import { currentDeviceInfo } from '@/features/auth/device';
import { DISCOVER_DESTINATION } from '@/features/auth/navigation';

const NOTICE_COPY: Record<AuthNotice, string> = {
  'session-expired': 'Your session has expired. Sign in again to continue.',
  'password-updated': 'Your password has been updated. Sign in with your new password.',
};

export default function SignInScreen() {
  const router = useRouter();
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // One-time notice (expired session / password updated): snapshot it
  // on mount (no setState during render), clear it from the provider
  // when this screen unmounts so it shows exactly once.
  const [notice] = useState<AuthNotice | null>(() => auth.notice);
  const clearNotice = auth.clearNotice;
  useEffect(() => () => clearNotice(), [clearNotice]);
  const [submitting, setSubmitting] = useState(false);
  const [retrySecondsLeft, setRetrySecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (retrySecondsLeft === null || retrySecondsLeft <= 0) return;
    const timer = setTimeout(() => {
      setRetrySecondsLeft((current) => (current === null ? null : current - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [retrySecondsLeft]);

  const rateLimited = retrySecondsLeft !== null && retrySecondsLeft > 0;

  const submit = () => {
    const emailProblem = validateEmail(email);
    const passwordProblem = validatePasswordPresent(password);
    setEmailError(emailProblem);
    setPasswordError(passwordProblem);
    setFormError(null);
    if (emailProblem || passwordProblem || submitting || rateLimited) return;

    setSubmitting(true);
    void (async () => {
      try {
        const outcome = await signIn(email.trim(), password, currentDeviceInfo());
        if (outcome.kind === 'session') {
          // No navigation here: the root AuthGuard sees the signed-in
          // status on this auth screen and replaces to the pending
          // destination (its single owner — a second replace here
          // would race it and could lose that destination).
          await auth.applySessionResponse(outcome.session);
        } else {
          auth.setPendingChallenge(outcome.challenge);
          router.replace('/(auth)/verify-email');
        }
      } catch (error) {
        setFormError(authErrorMessage(error));
        if (isRateLimitError(error)) {
          const seconds = error instanceof ApiError ? (error.retryAfterSeconds ?? 60) : 60;
          setRetrySecondsLeft(seconds);
        }
        // Credential and rate-limit failures clear the password (spec
        // error table); network failures keep it for a quick retry.
        if (!isOfflineError(error)) {
          setPassword('');
        }
      } finally {
        setSubmitting(false);
      }
    })();
  };

  const continueBrowsing = () => {
    // Consuming the pending destination clears it: the user chose not
    // to sign in, so there is nothing to restore afterwards.
    auth.takePendingDestination();
    router.replace(DISCOVER_DESTINATION as Href);
  };

  return (
    <AuthScreenShell title="Sign in" intro="Use your email and password to access your account.">
      {notice ? (
        <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
          {NOTICE_COPY[notice]}
        </ObsidianText>
      ) : null}
      <AuthField
        autoComplete="email"
        error={emailError}
        keyboardType="email-address"
        label="Email"
        onChangeText={(value) => {
          setEmail(value);
          setEmailError(null);
        }}
        placeholder="you@example.com"
        value={email}
      />
      <AuthField
        autoComplete="password"
        error={passwordError}
        label="Password"
        onChangeText={(value) => {
          setPassword(value);
          setPasswordError(null);
        }}
        onSubmitEditing={submit}
        placeholder="Your password"
        secure
        value={password}
      />
      {formError ? (
        <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
          {formError}
        </ObsidianText>
      ) : null}
      <AuthPrimaryButton disabled={rateLimited} label="Sign in" loading={submitting} onPress={submit} />
      <View>
        <AuthTextLink
          accessibilityLabel="Create account"
          label="Create account"
          onPress={() => router.push('/(auth)/create-account')}
        />
        <AuthTextLink
          accessibilityLabel="Forgot password"
          label="Forgot password?"
          onPress={() => router.push('/(auth)/recover-account')}
        />
        <AuthTextLink accessibilityLabel="Continue browsing without signing in" label="Continue browsing" onPress={continueBrowsing} />
      </View>
    </AuthScreenShell>
  );
}
