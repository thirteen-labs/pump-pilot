/**
 * Pending-destination handling (spec 0010): when a protected action
 * sends the user to sign in, the intended route is kept in memory
 * only, validated against an allowlist (never external URLs), and
 * restored with replacement after successful sign in. It is cleared
 * after use or on sign out, and never survives an app restart.
 */

export const HOME_DESTINATION = '/(tabs)';
export const DISCOVER_DESTINATION = '/(tabs)/discover';

const ALLOWED_DESTINATIONS = new Set<string>([
  HOME_DESTINATION,
  DISCOVER_DESTINATION,
  '/(tabs)/ai-bot',
  '/(tabs)/portfolio',
  '/(tabs)/settings',
  '/sessions',
  '/status',
]);

export function resolvePendingDestination(raw: string | null | undefined): string {
  return raw && ALLOWED_DESTINATIONS.has(raw) ? raw : HOME_DESTINATION;
}

export function isAllowedDestination(raw: string | null | undefined): boolean {
  return typeof raw === 'string' && ALLOWED_DESTINATIONS.has(raw);
}
