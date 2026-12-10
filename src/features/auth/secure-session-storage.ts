import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import {
  createMemorySessionStorage,
  parseStoredSession,
  type SessionStorageAdapter,
} from './session-storage';

/**
 * SecureStore-backed session persistence (Android Keystore / iOS
 * Keychain). Falls back to an in-memory store when SecureStore is
 * unavailable (web, or a device where it reports itself disabled):
 * the session then lasts for the app lifetime only, which is the
 * safe degradation. Storage failures are swallowed into "no session"
 * rather than crashing the app shell.
 */
const STORAGE_KEY = 'pump-pilot.auth.session.v1';

export function createSecureSessionStorage(): SessionStorageAdapter {
  const memory = createMemorySessionStorage();
  let memoryOnly = Platform.OS === 'web';

  async function ensureAvailable(): Promise<boolean> {
    if (memoryOnly) return false;
    try {
      const available = await SecureStore.isAvailableAsync();
      if (!available) memoryOnly = true;
      return available;
    } catch {
      memoryOnly = true;
      return false;
    }
  }

  return {
    async load() {
      if (!(await ensureAvailable())) return memory.load();
      try {
        return parseStoredSession(await SecureStore.getItemAsync(STORAGE_KEY));
      } catch {
        return null;
      }
    },
    async save(session) {
      if (!(await ensureAvailable())) {
        await memory.save(session);
        return;
      }
      try {
        await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(session));
      } catch {
        await memory.save(session);
      }
    },
    async clear() {
      await memory.clear();
      if (memoryOnly) return;
      try {
        await SecureStore.deleteItemAsync(STORAGE_KEY);
      } catch {
        // Nothing else safe to do; the entry, if any, is unusable
        // without the in-memory session state that references it.
      }
    },
  };
}
