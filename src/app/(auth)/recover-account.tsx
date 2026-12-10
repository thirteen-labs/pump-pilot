import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ObsidianText } from '@/components/obsidian-text';
import { AuthField, AuthPrimaryButton, AuthScreenShell, AuthTextLink } from '@/components/auth-fields';
import {
  RECOVERY_CONFIRMATION_COPY,
  authErrorMessage,
  requestPasswordReset,
  validateEmail,
} from '@/features/auth/client';
import { useAuth } from '@/features/auth/auth-provider';

export default function RecoverAccountScreen() {
  const router = useRouter();
  const auth = useAuth();
  // Preserved from an earlier step in this app session only (spec
  // 0010: preserve the email when reset was opened from recovery).
  const [email, setEmail] = useState(() => auth.resetEmail ?? '');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = () => {
    const problem = validateEmail(email);
    setEmailError(problem);
    setFormError(null);
    if (problem || submitting) return;

    const trimmed = email.trim();
    auth.setResetEmail(trimmed);
    setSubmitting(true);
    void (async () => {
      try {
        await requestPasswordReset(trimmed);
        // Same confirmation whether or not the account exists.
        setSent(true);
      } catch (error) {
        setFormError(authErrorMessage(error));
      } finally {
        setSubmitting(false);
      }
    })();
  };

  if (sent) {
    return (
      <AuthScreenShell title="Check your email">
        <ObsidianText accessibilityLiveRegion="polite" variant="bodySecondary">
          {RECOVERY_CONFIRMATION_COPY} If an account exists for that email, a single-use reset link is on
          its way and expires in 30 minutes.
        </ObsidianText>
        <AuthPrimaryButton label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </AuthScreenShell>
    );
  }

  return (
    <AuthScreenShell
      title="Recover account"
      intro="Enter your account email and we'll send a single-use reset link."
    >
      <AuthField
        autoComplete="email"
        error={emailError}
        keyboardType="email-address"
        label="Email"
        onChangeText={(value) => {
          setEmail(value);
          setEmailError(null);
        }}
        onSubmitEditing={submit}
        placeholder="you@example.com"
        value={email}
      />
      {formError ? (
        <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
          {formError}
        </ObsidianText>
      ) : null}
      <AuthPrimaryButton label="Send reset link" loading={submitting} onPress={submit} />
      <AuthTextLink
        accessibilityLabel="Back to sign in"
        label="Back to sign in"
        onPress={() => router.replace('/(auth)/sign-in')}
      />
    </AuthScreenShell>
  );
}
