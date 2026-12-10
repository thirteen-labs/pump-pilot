import { CACHE_BUSTER, CACHE_MAX_AGE_MS, QUERY_CACHE_KEY } from './query-client';
import { createQueryPersister, type KeyValueStorage } from './query-persister-core';

export type { KeyValueStorage, PersisterOptions } from './query-persister-core';
export { createQueryPersister, isValidPersistedClient } from './query-persister-core';

// Web binding: localStorage, mirroring appearance-storage.web.ts. Server
// rendering has no window, so every operation degrades to a no-op/null
// instead of throwing. The persisted cache is disposable by design
// (versioned buster + maxAge), so quota/blocked-storage failures are
// swallowed rather than breaking the app.
const webStorage: KeyValueStorage = {
  getItem(key) {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      return;
    }
  },
  removeItem(key) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      return;
    }
  },
};

export const queryPersister = createQueryPersister(webStorage, {
  key: QUERY_CACHE_KEY,
  buster: CACHE_BUSTER,
  maxAge: CACHE_MAX_AGE_MS,
});
