import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import { AuthField, AuthPrimaryButton, AuthScreenShell, AuthTextLink } from '@/components/auth-fields';
import { ApiError } from '@/services/data-api';
import {
  authErrorMessage,
  formatRetryAfter,
  resendVerification,
  verifyEmail,
} from '@/features/auth/client';
import { useAuth } from '@/features/auth/auth-provider';
import { currentDeviceInfo } from '@/features/auth/device';

function formatClockTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? 'soon'
    : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function VerifyEmailScreen() {
  const router = useRouter();
  const auth = useAuth();
  const challenge = auth.pendingChallenge;
  const [code, setCode] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!challenge) {
    // The challenge lives only in memory (spec 0010): after an app
    // restart there is nothing to verify against — sign in again to
    // request a fresh code.
    return (
      <AuthScreenShell title="Verify your email">
        <ObsidianText variant="bodySecondary">
          This verification request is no longer active. Sign in to request a new code.
        </ObsidianText>
        <AuthPrimaryButton label="Go to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </AuthScreenShell>
    );
  }

  const resendAt = new Date(challenge.resendAvailableAt).getTime();
  const resendWaitSeconds = Math.max(0, Math.ceil((resendAt - nowMs) / 1000));
  const codeDigits = code.replace(/\D/g, '').slice(0, 6);

  const submit = () => {
    if (submitting || codeDigits.length !== 6) {
      if (codeDigits.length !== 6) {
        setFormError('Enter the six digit code from your email.');
      }
      return;
    }
    setSubmitting(true);
    setFormError(null);
    void (async () => {
      try {
        const session = await verifyEmail(challenge.challengeId, codeDigits, currentDeviceInfo());
        // The root AuthGuard owns the post-sign-in replace to the
        // pending destination (see sign-in screen).
        await auth.applySessionResponse(session);
      } catch (error) {
        setFormError(authErrorMessage(error));
        setCode('');
      } finally {
        setSubmitting(false);
      }
    })();
  };

  const resend = () => {
    if (resending || resendWaitSeconds > 0) return;
    setResending(true);
    setFormError(null);
    void (async () => {
      try {
        const fresh = await resendVerification(challenge.challengeId);
        auth.setPendingChallenge(fresh);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'INVALID_CHALLENGE') {
          auth.setPendingChallenge(null);
          setFormError('This verification request is no longer valid. Sign in to request a new code.');
        } else {
          setFormError(authErrorMessage(error));
        }
      } finally {
        setResending(false);
      }
    })();
  };

  return (
    <AuthScreenShell
      title="Verify your email"
      intro={`Enter the six digit code sent to ${challenge.maskedEmail}. It expires at ${formatClockTime(challenge.expiresAt)}.`}
    >
      <AuthField
        autoComplete="off"
        keyboardType="number-pad"
        label="Verification code"
        onChangeText={(value) => {
          setCode(value.replace(/\D/g, '').slice(0, 6));
          setFormError(null);
        }}
        onSubmitEditing={submit}
        placeholder="123456"
        value={codeDigits}
      />
      {formError ? (
        <ObsidianText accessibilityLiveRegion="assertive" variant="supporting">
          {formError}
        </ObsidianText>
      ) : null}
      <AuthPrimaryButton label="Verify email" loading={submitting} onPress={submit} />
      <View>
        <AuthTextLink
          accessibilityLabel={resendWaitSeconds > 0 ? `Resend code available in ${formatRetryAfter(resendWaitSeconds)}` : 'Resend verification code'}
          label={resending ? 'Sending…' : resendWaitSeconds > 0 ? `Resend code in ${formatRetryAfter(resendWaitSeconds)}` : 'Resend code'}
          onPress={resend}
        />
        <AuthTextLink
          accessibilityLabel="Back to sign in"
          label="Back to sign in"
          onPress={() => router.replace('/(auth)/sign-in')}
        />
      </View>
    </AuthScreenShell>
  );
}
