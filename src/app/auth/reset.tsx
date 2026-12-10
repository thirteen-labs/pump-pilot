import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianText } from '@/components/obsidian-text';
import { useAuth } from '@/features/auth/auth-provider';

/**
 * Landing route for emailed reset links (`/auth/reset?token=…` on the
 * web host, or `pumppilot://auth/reset?token=…` in the app). The token
 * is moved into auth-service memory and the route is replaced
 * immediately, so the token never persists in navigation state or
 * history (spec 0010 AC-11). Without a token there is nothing to
 * reset, so the user is sent to recovery instead.
 */
export default function AuthResetLandingScreen() {
  const router = useRouter();
  const auth = useAuth();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const handledRef = useRef(false);

  const token = Array.isArray(params.token) ? params.token[0] : params.token;

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;
    if (token) {
      auth.setResetToken(token);
      router.replace('/(auth)/reset-password');
    } else {
      router.replace('/(auth)/recover-account');
    }
    // Run once with the token this landing was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <ObsidianScreen>
      <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
        Opening your reset link…
      </ObsidianText>
    </ObsidianScreen>
  );
}
