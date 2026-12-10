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

export type GuardAction = 'none' | 'protect-sessions' | 'restore-pending';

/**
 * Pure route guard decision (spec 0010 AC-6, AC-9), extracted from the
 * root AuthGuard so the table is testable without a router:
 * - signed out on `/sessions`: protect it (pend the destination, then
 *   sign in; a deliberate sign out from that screen suppresses the pend)
 * - signed in on an auth entry screen (except reset password): restore
 *   the pending destination (or Home)
 * - everything else, including hydrating and public tabs: no action
 */
export function resolveGuardAction(
  status: 'hydrating' | 'signed-out' | 'signed-in',
  segments: readonly string[],
): GuardAction {
  const [root, leaf] = segments;
  if (status === 'signed-out' && root === 'sessions') return 'protect-sessions';
  if (status === 'signed-in' && root === '(auth)' && leaf !== 'reset-password') return 'restore-pending';
  return 'none';
}
