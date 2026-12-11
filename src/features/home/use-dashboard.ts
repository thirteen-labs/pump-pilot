import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '../auth/auth-provider';
import { isDefinitiveSessionEnd } from '../auth/client';
import { fetchDashboard } from './api';
import {
  HOME_DASHBOARD_UNAVAILABLE,
  mergeDashboardSnapshot,
  type HomeDashboardModel,
} from './dashboard';

const DASHBOARD_REFRESH_MS = 30_000;

/**
 * Home dashboard read model (spec 0008 AC-7/AC-8): one authenticated
 * aggregate read, held only in memory for the current app session.
 * Refreshes on screen focus, pull-to-refresh, and every 30s while the
 * screen is focused and the app is foregrounded; the interval pauses
 * in the background. A failed refresh keeps the last validated
 * snapshot marked stale per section. Signed-out use renders no account
 * values and clears the snapshot; a definitive session rejection also
 * ends the local session through the auth provider.
 *
 * The snapshot deliberately bypasses the persisted query cache: spec
 * 0008 requires account values to not survive an app restart.
 */
export function useHomeDashboard() {
  const auth = useAuth();
  const signedIn = auth.status === 'signed-in';
  const sessionId = auth.sessionId;
  const [model, setModel] = useState<HomeDashboardModel>(HOME_DASHBOARD_UNAVAILABLE);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const refresh = useCallback((): Promise<void> => {
    if (inFlightRef.current) return inFlightRef.current;
    const flight = (async () => {
      const token = await auth.getAccessToken();
      if (!token) {
        // Offline refresh attempt: keep any held snapshot, marked stale.
        setModel((previous) => mergeDashboardSnapshot(previous, null));
        return;
      }
      try {
        const wire = await fetchDashboard(token);
        setModel((previous) => mergeDashboardSnapshot(previous, wire));
      } catch (error) {
        if (isDefinitiveSessionEnd(error)) {
          auth.expireSession();
          setModel(HOME_DASHBOARD_UNAVAILABLE);
          return;
        }
        setModel((previous) => mergeDashboardSnapshot(previous, null));
      }
    })();
    inFlightRef.current = flight;
    setIsRefreshing(true);
    void flight.finally(() => {
      inFlightRef.current = null;
      setIsRefreshing(false);
    });
    return flight;
  }, [auth]);

  // Session subject changes (sign-in as someone else, expiry, sign-out)
  // clear the snapshot before any new values render for that subject.
  // Render-time adjustment (the React-recommended pattern) avoids an
  // effect cascade and a flash of the previous subject's values.
  const [prevSessionId, setPrevSessionId] = useState(sessionId);
  const [prevSignedIn, setPrevSignedIn] = useState(signedIn);
  if (sessionId !== prevSessionId || signedIn !== prevSignedIn) {
    setPrevSessionId(sessionId);
    setPrevSignedIn(signedIn);
    setModel(HOME_DASHBOARD_UNAVAILABLE);
  }

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return undefined;
      void refresh();
      const interval = setInterval(() => {
        if (AppState.currentState === 'active') void refresh();
      }, DASHBOARD_REFRESH_MS);
      return () => clearInterval(interval);
    }, [refresh, signedIn]),
  );

  return {
    model,
    signedIn,
    isRefreshing,
    refresh: () => void refresh(),
  };
}

export type UseHomeDashboard = ReturnType<typeof useHomeDashboard>;
