import { describe, expect, it } from 'vitest';

import { shouldRefreshForSession } from '../../src/features/auth/session-refresh';

describe('shouldRefreshForSession', () => {
  it('refreshes cached screens on a fresh sign-in', () => {
    expect(shouldRefreshForSession(null, 'session-1')).toBe(true);
  });

  it('refreshes cached screens when a different session is restored', () => {
    expect(shouldRefreshForSession('old-session', 'new-session')).toBe(true);
  });

  it('does not refetch every screen on access-token refresh', () => {
    expect(shouldRefreshForSession('same-session', 'same-session')).toBe(false);
  });
});
