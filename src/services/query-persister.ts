import Storage from 'expo-sqlite/kv-store';

import { CACHE_BUSTER, CACHE_MAX_AGE_MS, QUERY_CACHE_KEY } from './query-client';
import { createQueryPersister } from './query-persister-core';

export type { KeyValueStorage, PersisterOptions } from './query-persister-core';
export { createQueryPersister, isValidPersistedClient } from './query-persister-core';

// Native/iOS/Android binding: SQLite-backed key value storage.
// The web build resolves query-persister.web.ts instead, so expo-sqlite's
// WASM worker never enters the server-rendered web bundle.
export const queryPersister = createQueryPersister(Storage, {
  key: QUERY_CACHE_KEY,
  buster: CACHE_BUSTER,
  maxAge: CACHE_MAX_AGE_MS,
});
