import { Stack } from 'expo-router';

/**
 * Auth entry screens never show the main tab bar (spec 0010 AC-1).
 * The shared brand header lives in AuthScreenShell; back behavior is
 * the platform default (Android back returns to the public screen
 * that opened sign in).
 */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
