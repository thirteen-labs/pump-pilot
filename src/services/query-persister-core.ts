import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';

// Platform-free persister logic shared by the native (expo-sqlite) and web
// (localStorage) bindings in query-persister.ts / query-persister.web.ts.
export interface KeyValueStorage {
  getItem(key: string): string | null | undefined | Promise<string | null | undefined>;
  setItem(key: string, value: string): unknown | Promise<unknown>;
  removeItem(key: string): unknown | Promise<unknown>;
}

export interface PersisterOptions {
  key: string;
  buster: string;
  maxAge: number;
}

export function isValidPersistedClient(
  client: unknown,
  options: PersisterOptions,
): client is PersistedClient {
  if (typeof client !== 'object' || client === null) return false;
  const value = client as Partial<PersistedClient>;
  if (value.buster !== options.buster) return false;
  if (typeof value.timestamp !== 'number' || !Number.isFinite(value.timestamp)) return false;
  if (Date.now() - value.timestamp > options.maxAge) return false;
  const state = value.clientState;
  if (typeof state !== 'object' || state === null) return false;
  return Array.isArray(state.queries) && Array.isArray(state.mutations);
}

export function createQueryPersister(
  storage: KeyValueStorage,
  options: PersisterOptions,
): Persister {
  return {
    async persistClient(client) {
      await storage.setItem(options.key, JSON.stringify(client));
    },

    async restoreClient() {
      const raw = await storage.getItem(options.key);
      if (!raw) return undefined;

      try {
        const client: unknown = JSON.parse(raw);
        if (isValidPersistedClient(client, options)) {
          return client;
        }
      } catch {
        // A malformed payload is treated the same as a stale one.
      }
      await storage.removeItem(options.key);
      return undefined;
    },

    async removeClient() {
      await storage.removeItem(options.key);
    },
  };
}
