import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import { AuthField, AuthPrimaryButton, AuthScreenShell, AuthTextLink } from '@/components/auth-fields';
import {
  RECOVERY_CONFIRMATION_COPY,
  authErrorMessage,
  register,
  validateEmail,
  validatePasswordConfirmation,
  validatePasswordPresent,
} from '@/features/auth/client';
import { useAuth } from '@/features/auth/auth-provider';

export default function CreateAccountScreen() {
  const router = useRouter();
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmationError, setConfirmationError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [acceptedOnly, setAcceptedOnly] = useState(false);

  const submit = () => {
    const emailProblem = validateEmail(email);
    const passwordProblem = validatePasswordPresent(password);
    const confirmationProblem =
      validatePasswordPresent(confirmation) === null && password.length > 0
        ? validatePasswordConfirmation(password, confirmation)
        : validatePasswordPresent(confirmation);
    setEmailError(emailProblem);
    setPasswordError(passwordProblem);
    setConfirmationError(confirmationProblem);
    setFormError(null);
    if (emailProblem || passwordProblem || confirmationProblem || submitting) return;

    setSubmitting(true);
    void (async () => {
      try {
        const outcome = await register(email.trim(), password);
        if (outcome.kind === 'challenge') {
          auth.setPendingChallenge(outcome.challenge);
          router.replace('/(auth)/verify-email');
        } else {
          // Generic accepted shape: never reveal whether the email
          // already belongs to an account (spec 0010 AC-2/AC-5).
          setAcceptedOnly(true);
        }
      } catch (error) {
        setFormError(authErrorMessage(error));
      } finally {
        setSubmitting(false);
      }
    })();
  };

  if (acceptedOnly) {
    return (
      <AuthScreenShell title="Check your email">
        <ObsidianText accessibilityLiveRegion="polite" variant="bodySecondary">
          {RECOVERY_CONFIRMATION_COPY} If you already have an account, sign in instead.
        </ObsidianText>
        <AuthPrimaryButton label="Go to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </AuthScreenShell>
    );
  }

  return (
    <AuthScreenShell
      title="Create account"
      intro="We'll email you a six digit code to verify this address."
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
        placeholder="you@example.com"
        value={email}
      />
      <AuthField
        autoComplete="new-password"
        error={passwordError}
        hint="At least 8 characters. The server checks the final policy."
        label="Password"
        onChangeText={(value) => {
          setPassword(value);
          setPasswordError(null);
        }}
        placeholder="Choose a password"
        secure
        value={password}
      />
      <AuthField
        autoComplete="new-password"
        error={confirmationError}
        label="Confirm password"
        onChangeText={(value) => {
          setConfirmation(value);
          setConfirmationError(null);
        }}
        onSubmitEditing={submit}
        placeholder="Repeat your password"
        secure
        value={confirmation}
      />
      {formError ? (
        <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
          {formError}
        </ObsidianText>
      ) : null}
      <AuthPrimaryButton label="Create account" loading={submitting} onPress={submit} />
      <View>
        <AuthTextLink
          accessibilityLabel="Already have an account, sign in"
          label="Already have an account? Sign in"
          onPress={() => router.push('/(auth)/sign-in')}
        />
      </View>
    </AuthScreenShell>
  );
}
