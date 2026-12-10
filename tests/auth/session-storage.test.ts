import { describe, expect, it } from 'vitest';

import type { AuthSessionResponse } from '../../src/features/auth/contracts';
import {
  createMemorySessionStorage,
  isAccessTokenStale,
  isRefreshTokenExpired,
  parseStoredSession,
  resolveHydrationPlan,
  sessionFromResponse,
  type StoredSession,
} from '../../src/features/auth/session-storage';

const USER_ID = '3f6d0d3e-2b7a-4c1d-9e8f-0a1b2c3d4e5f';
const SESSION_ID = '9a8b7c6d-5e4f-4321-9876-0123456789ab';

function storedSession(overrides: Partial<StoredSession> = {}): StoredSession {
  return {
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
    accessExpiresAt: '2026-12-10T19:00:00.000Z',
    refreshExpiresAt: '2027-01-09T18:45:00.000Z',
    sessionId: SESSION_ID,
    user: { id: USER_ID, email: 'jane@example.com', emailVerifiedAt: '2026-12-10T18:45:00.000Z' },
    ...overrides,
  };
}

describe('parseStoredSession', () => {
  it('round-trips a valid stored record', () => {
    const session = storedSession();
    expect(parseStoredSession(JSON.stringify(session))).toEqual(session);
  });

  it('returns null for missing, non-JSON, or malformed records', () => {
    expect(parseStoredSession(null)).toBeNull();
    expect(parseStoredSession('not json')).toBeNull();
    expect(parseStoredSession('{}')).toBeNull();
    expect(parseStoredSession(JSON.stringify({ ...storedSession(), accessToken: '' }))).toBeNull();
    expect(
      parseStoredSession(JSON.stringify({ ...storedSession(), sessionId: 'not-a-uuid' })),
    ).toBeNull();
  });
});

describe('sessionFromResponse', () => {
  it('extracts the persisted fields from a session response', () => {
    const response: AuthSessionResponse = {
      accessToken: 'a1',
      accessExpiresAt: '2026-12-10T19:00:00.000Z',
      refreshToken: 'r1',
      refreshExpiresAt: '2027-01-09T18:45:00.000Z',
      session: {
        id: SESSION_ID,
        deviceName: 'Pixel',
        platform: 'android',
        current: true,
        createdAt: '2026-12-10T18:45:00.000Z',
        lastActiveAt: '2026-12-10T18:45:00.000Z',
      },
      user: { id: USER_ID, email: 'jane@example.com', emailVerifiedAt: '2026-12-10T18:45:00.000Z' },
    };
    expect(sessionFromResponse(response)).toEqual({
      accessToken: 'a1',
      refreshToken: 'r1',
      accessExpiresAt: '2026-12-10T19:00:00.000Z',
      refreshExpiresAt: '2027-01-09T18:45:00.000Z',
      sessionId: SESSION_ID,
      user: response.user,
    });
  });
});

describe('expiry checks', () => {
  const now = new Date('2026-12-10T18:45:00.000Z').getTime();

  it('treats tokens inside the 60s skew window as stale', () => {
    // Access expires 19:00; at 18:59:30 it is within the skew window.
    const nearExpiry = new Date('2026-12-10T18:59:30.000Z').getTime();
    expect(isAccessTokenStale(storedSession(), nearExpiry)).toBe(true);
    expect(isAccessTokenStale(storedSession(), now)).toBe(false);
    expect(isAccessTokenStale(storedSession(), now + 16 * 60_000)).toBe(true);
  });

  it('detects refresh-token expiry at the nominal time', () => {
    expect(isRefreshTokenExpired(storedSession(), now)).toBe(false);
    const after = new Date('2027-01-09T18:45:01.000Z').getTime();
    expect(isRefreshTokenExpired(storedSession(), after)).toBe(true);
  });
});

describe('resolveHydrationPlan', () => {
  const now = new Date('2026-12-10T18:45:00.000Z').getTime();

  it('signs out when nothing is stored', () => {
    expect(resolveHydrationPlan(null, now)).toBe('signed-out');
  });

  it('commits a stored session whose access token is still usable', () => {
    expect(resolveHydrationPlan(storedSession(), now)).toBe('commit');
  });

  it('refreshes first when access is stale but refresh is alive', () => {
    const afterAccess = new Date('2026-12-10T19:05:00.000Z').getTime();
    expect(resolveHydrationPlan(storedSession(), afterAccess)).toBe('refresh-first');
    // Inside the 60 second skew window already counts as stale.
    const nearExpiry = new Date('2026-12-10T18:59:30.000Z').getTime();
    expect(resolveHydrationPlan(storedSession(), nearExpiry)).toBe('refresh-first');
  });

  it('clears when the refresh token is dead too', () => {
    const dead = storedSession({
      accessExpiresAt: '2026-12-10T18:00:00.000Z',
      refreshExpiresAt: '2026-12-10T18:30:00.000Z',
    });
    expect(resolveHydrationPlan(dead, now)).toBe('refresh-expired');
  });
});

describe('createMemorySessionStorage', () => {
  it('saves, loads, and clears a session', async () => {
    const storage = createMemorySessionStorage();
    expect(await storage.load()).toBeNull();
    await storage.save(storedSession());
    expect(await storage.load()).toEqual(storedSession());
    await storage.clear();
    expect(await storage.load()).toBeNull();
  });
});
