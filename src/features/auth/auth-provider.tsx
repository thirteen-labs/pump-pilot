import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import { ApiError } from '@/services/data-api';

import {
  isDefinitiveSessionEnd,
  refreshSession,
  signOut as signOutRequest,
} from './client';
import type { AuthSessionResponse, AuthUser, VerificationChallenge } from './contracts';
import { currentDeviceInfo } from './device';
import { isAllowedDestination, resolvePendingDestination } from './navigation';
import { createSecureSessionStorage } from './secure-session-storage';
import { shouldRefreshForSession } from './session-refresh';
import {
  isAccessTokenStale,
  resolveHydrationPlan,
  sessionFromResponse,
  type SessionStorageAdapter,
  type StoredSession,
} from './session-storage';

/**
 * Client auth service (spec 0010): owns session hydration, token
 * refresh, expiry, and the in-memory-only flows (verification
 * challenge, reset token, pending destination). Screens never touch
 * storage or tokens directly — they call these methods and render
 * the resulting state. Nothing here is persisted except the session
 * record in SecureStore.
 */

export type AuthStatus = 'hydrating' | 'signed-out' | 'signed-in';
export type AuthNotice = 'session-expired' | 'password-updated';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  sessionId: string | null;
  notice: AuthNotice | null;
  pendingChallenge: VerificationChallenge | null;
  resetToken: string | null;
  resetEmail: string | null;
  /** Returns a usable access token, refreshing first when needed. */
  getAccessToken: () => Promise<string | null>;
  /** Adopts a fresh session response (sign-in / verify / refresh). */
  applySessionResponse: (response: AuthSessionResponse) => Promise<void>;
  /** Server-confirmed sign out. A session the server already ended clears locally; other failures throw and keep the session. */
  signOut: () => Promise<void>;
  /** Ends the local session after a server-side 401; keeps the destination. */
  expireSession: () => void;
  clearNotice: () => void;
  showNotice: (notice: AuthNotice) => void;
  setPendingDestination: (path: string) => void;
  takePendingDestination: () => string;
  /**
   * One-shot: true exactly once after an explicit sign-out, so the
   * route guard does not immediately re-pend the protected route the
   * user just signed out from.
   */
  consumeSignOutSuppression: () => boolean;
  setPendingChallenge: (challenge: VerificationChallenge | null) => void;
  setResetToken: (token: string | null) => void;
  setResetEmail: (email: string | null) => void;
  clearResetFlow: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  onSessionCleared,
  onSessionEstablished,
}: {
  children: ReactNode;
  /** Drops private client caches whenever the session ends. */
  onSessionCleared?: () => void;
  /** Refreshes cached data when a new session begins (not on token refresh). */
  onSessionEstablished?: () => void;
}) {
  const [storage] = useState<SessionStorageAdapter>(createSecureSessionStorage);

  const [status, setStatus] = useState<AuthStatus>('hydrating');
  const [session, setSession] = useState<StoredSession | null>(null);
  const [notice, setNotice] = useState<AuthNotice | null>(null);
  const [pendingChallenge, setPendingChallenge] = useState<VerificationChallenge | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState<string | null>(null);

  const signOutSuppressionRef = useRef(false);
  const sessionRef = useRef<StoredSession | null>(null);
  const pendingDestinationRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef<Promise<string | null> | null>(null);
  const onSessionClearedRef = useRef(onSessionCleared);
  const onSessionEstablishedRef = useRef(onSessionEstablished);
  const establishedSessionIdRef = useRef<string | null>(null);
  useEffect(() => {
    onSessionClearedRef.current = onSessionCleared;
    onSessionEstablishedRef.current = onSessionEstablished;
  }, [onSessionCleared, onSessionEstablished]);

  const commitSession = useCallback((next: StoredSession) => {
    sessionRef.current = next;
    setSession(next);
    setStatus('signed-in');
    // A new session id means a real sign-in, verify, or restored session
    // at launch. Plain access-token refresh keeps the same id and must
    // not refetch every screen.
    if (shouldRefreshForSession(establishedSessionIdRef.current, next.sessionId)) {
      establishedSessionIdRef.current = next.sessionId;
      onSessionEstablishedRef.current?.();
    }
  }, []);

  const clearLocalSession = useCallback(
    async (options: { notice: AuthNotice | null; clearPendingDestination: boolean; explicitSignOut?: boolean }) => {
      signOutSuppressionRef.current = options.explicitSignOut ?? false;
      sessionRef.current = null;
      establishedSessionIdRef.current = null;
      setSession(null);
      setStatus('signed-out');
      setNotice(options.notice);
      setPendingChallenge(null);
      setResetToken(null);
      setResetEmail(null);
      if (options.clearPendingDestination) {
        pendingDestinationRef.current = null;
      }
      await storage.clear();
      onSessionClearedRef.current?.();
    },
    [storage],
  );

  const expireSession = useCallback(() => {
    void clearLocalSession({ notice: 'session-expired', clearPendingDestination: false });
  }, [clearLocalSession]);

  const refreshNow = useCallback((): Promise<string | null> => {
    if (refreshInFlightRef.current) return refreshInFlightRef.current;
    const current = sessionRef.current;
    if (!current) return Promise.resolve(null);

    const flight = (async () => {
      try {
        const response = await refreshSession(current.refreshToken, currentDeviceInfo());
        if (sessionRef.current !== current) return null; // Cleared or replaced while in flight.
        const next = sessionFromResponse(response);
        await storage.save(next);
        commitSession(next);
        return next.accessToken;
      } catch (error) {
        if (isDefinitiveSessionEnd(error)) {
          expireSession();
        }
        // Network/other failures keep the stored session for a later retry.
        return null;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = flight;
    return flight;
  }, [commitSession, expireSession, storage]);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const current = sessionRef.current;
    if (!current) return null;
    if (!isAccessTokenStale(current)) return current.accessToken;
    return refreshNow();
  }, [refreshNow]);

  // Hydration: restore the stored session, refreshing once if the
  // access token is already stale. A dead refresh token ends the
  // session with the expired notice; a network failure keeps the
  // stored record but stays signed out until the server confirms it.
  useEffect(() => {
    let active = true;
    void (async () => {
      const stored = await storage.load();
      if (!active) return;
      const plan = resolveHydrationPlan(stored);
      if (!stored || plan === 'signed-out') {
        setStatus('signed-out');
        return;
      }
      if (plan === 'commit') {
        commitSession(stored);
        return;
      }
      if (plan === 'refresh-expired') {
        await clearLocalSession({ notice: 'session-expired', clearPendingDestination: false });
        return;
      }
      sessionRef.current = stored;
      const accessToken = await refreshNow();
      if (!active) return;
      if (accessToken) {
        setStatus('signed-in');
      } else if (sessionRef.current === stored) {
        // Refresh could not complete (offline): keep the stored record
        // for the next launch or sign in, but do not present it as
        // signed in until the server confirms it (spec 0010 AC-9).
        setStatus('signed-out');
      }
      // Otherwise refreshNow hard-expired the session already.
    })();
    return () => {
      active = false;
    };
  }, [clearLocalSession, commitSession, refreshNow, storage]);

  // Proactive refresh shortly before the access token goes stale.
  useEffect(() => {
    if (!session || status !== 'signed-in') return;
    const refreshAt = new Date(session.accessExpiresAt).getTime() - 60_000;
    const delay = Math.max(0, refreshAt - Date.now());
    const timer = setTimeout(() => {
      void refreshNow();
    }, delay);
    return () => clearTimeout(timer);
  }, [session, status, refreshNow]);

  const applySessionResponse = useCallback(
    async (response: AuthSessionResponse) => {
      const next = sessionFromResponse(response);
      await storage.save(next);
      signOutSuppressionRef.current = false;
      setNotice(null);
      setPendingChallenge(null);
      commitSession(next);
    },
    [commitSession, storage],
  );

  const signOut = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      if (!sessionRef.current) return; // Already ended by a hard expiry.
      throw new ApiError('The server could not be reached.', 0, 'NETWORK_ERROR');
    }
    try {
      await signOutRequest(token);
    } catch (error) {
      // A definitive rejection means the server session is already
      // ended (revoked elsewhere): that end state is what sign out
      // wants, so clear locally instead of trapping the user in
      // retries that can never succeed. Network and other failures
      // still throw and keep the session (spec 0010 AC-8).
      if (isDefinitiveSessionEnd(error)) {
        await clearLocalSession({ notice: null, clearPendingDestination: true, explicitSignOut: true });
        return;
      }
      throw error;
    }
    await clearLocalSession({ notice: null, clearPendingDestination: true, explicitSignOut: true });
  }, [clearLocalSession, getAccessToken]);

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const showNotice = useCallback((next: AuthNotice) => {
    setNotice(next);
  }, []);

  const setPendingDestination = useCallback((path: string) => {
    if (isAllowedDestination(path)) {
      pendingDestinationRef.current = path;
    }
  }, []);

  const takePendingDestination = useCallback((): string => {
    const destination = resolvePendingDestination(pendingDestinationRef.current);
    pendingDestinationRef.current = null;
    return destination;
  }, []);

  const consumeSignOutSuppression = useCallback((): boolean => {
    const suppressed = signOutSuppressionRef.current;
    signOutSuppressionRef.current = false;
    return suppressed;
  }, []);

  const clearResetFlow = useCallback(() => {
    setResetToken(null);
    setResetEmail(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user: session?.user ?? null,
      sessionId: session?.sessionId ?? null,
      notice,
      pendingChallenge,
      resetToken,
      resetEmail,
      getAccessToken,
      applySessionResponse,
      signOut,
      expireSession,
      clearNotice,
      showNotice,
      setPendingDestination,
      takePendingDestination,
      consumeSignOutSuppression,
      setPendingChallenge,
      setResetToken,
      setResetEmail,
      clearResetFlow,
    }),
    [
      status,
      session,
      notice,
      pendingChallenge,
      resetToken,
      resetEmail,
      getAccessToken,
      applySessionResponse,
      signOut,
      expireSession,
      clearNotice,
      showNotice,
      setPendingDestination,
      takePendingDestination,
      consumeSignOutSuppression,
      clearResetFlow,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return value;
}
