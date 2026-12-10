import { z } from 'zod';

import { AuthUserSchema, type AuthSessionResponse } from './contracts';

/**
 * Persisted client session (spec 0010 AC-11: only the auth service's
 * approved secure storage may hold credentials). This module is pure —
 * the SecureStore adapter lives in secure-session-storage.ts and the
 * provider picks between adapters per platform.
 *
 * Refresh freely: every server rotation rewrites this record, and a
 * stored record never grants anything by itself — the server still
 * validates both tokens on every request.
 */
export const StoredSessionSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  accessExpiresAt: z.string().datetime(),
  refreshExpiresAt: z.string().datetime(),
  sessionId: z.string().uuid(),
  user: AuthUserSchema,
});
export type StoredSession = z.infer<typeof StoredSessionSchema>;

export interface SessionStorageAdapter {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
}

/** Refresh tokens rotate before nominal expiry to avoid racey 401s. */
export const ACCESS_EXPIRY_SKEW_MS = 60_000;

export function sessionFromResponse(response: AuthSessionResponse): StoredSession {
  return {
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
    accessExpiresAt: response.accessExpiresAt,
    refreshExpiresAt: response.refreshExpiresAt,
    sessionId: response.session.id,
    user: response.user,
  };
}

/** Parses a stored record; anything malformed is treated as no session. */
export function parseStoredSession(raw: string | null): StoredSession | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = StoredSessionSchema.safeParse(parsed);
  return result.success ? result.data : null;
}

/** True when the access token should no longer be sent (with skew). */
export function isAccessTokenStale(session: StoredSession, nowMs: number = Date.now()): boolean {
  return new Date(session.accessExpiresAt).getTime() - ACCESS_EXPIRY_SKEW_MS <= nowMs;
}

export function isRefreshTokenExpired(session: StoredSession, nowMs: number = Date.now()): boolean {
  return new Date(session.refreshExpiresAt).getTime() <= nowMs;
}

export type HydrationPlan = 'signed-out' | 'commit' | 'refresh-expired' | 'refresh-first';

/**
 * Pure hydration decision for a stored record (spec 0010 AC-9):
 * - no record: signed out
 * - access token still usable: commit it as signed in
 * - access stale and refresh token dead: clear with the expired notice
 * - access stale but refresh alive: refresh before anyone is signed in
 */
export function resolveHydrationPlan(
  session: StoredSession | null,
  nowMs: number = Date.now(),
): HydrationPlan {
  if (!session) return 'signed-out';
  if (!isAccessTokenStale(session, nowMs)) return 'commit';
  if (isRefreshTokenExpired(session, nowMs)) return 'refresh-expired';
  return 'refresh-first';
}

/**
 * In-memory adapter. Used on web (SecureStore is unavailable there)
 * and whenever the native store reports itself unavailable — sessions
 * then last for the page/app lifetime only.
 */
export function createMemorySessionStorage(): SessionStorageAdapter {
  let stored: StoredSession | null = null;
  return {
    async load() {
      return stored;
    },
    async save(session) {
      stored = session;
    },
    async clear() {
      stored = null;
    },
  };
}
