import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite/kv-store', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

import {
  createQueryPersister,
  isValidPersistedClient,
  type KeyValueStorage,
  type PersisterOptions,
} from '../../src/services/query-persister';

const options: PersisterOptions = {
  key: 'pumppilot.query.cache',
  buster: 'pumppilot.feed.v1',
  maxAge: 60_000,
};

const client = {
  timestamp: Date.parse('2026-12-09T12:00:00.000Z'),
  buster: options.buster,
  clientState: { mutations: [], queries: [] },
};

function fakeStorage(initial?: string): KeyValueStorage & { value: string | null; writes: number; removals: number } {
  return {
    value: initial ?? null,
    writes: 0,
    removals: 0,
    getItem() {
      return this.value;
    },
    setItem(_key, value) {
      this.writes += 1;
      this.value = value;
    },
    removeItem() {
      this.removals += 1;
      this.value = null;
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('query cache persistence', () => {
  it('restores a current client with a matching buster', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(client.timestamp + 1_000);
    const storage = fakeStorage(JSON.stringify(client));

    const result = await createQueryPersister(storage, options).restoreClient();
    expect(result).toEqual(client);
    expect(storage.removals).toBe(0);
  });

  it('discards a cache with a different buster', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(client.timestamp + 1_000);
    const storage = fakeStorage(JSON.stringify({ ...client, buster: 'old.buster' }));

    const result = await createQueryPersister(storage, options).restoreClient();
    expect(result).toBeUndefined();
    expect(storage.removals).toBe(1);
  });

  it('discards an expired entry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(client.timestamp + options.maxAge + 1);
    const storage = fakeStorage(JSON.stringify(client));

    const result = await createQueryPersister(storage, options).restoreClient();
    expect(result).toBeUndefined();
    expect(storage.removals).toBe(1);
  });

  it('discards malformed JSON without throwing', async () => {
    const storage = fakeStorage('{not json');
    const result = await createQueryPersister(storage, options).restoreClient();
    expect(result).toBeUndefined();
    expect(storage.removals).toBe(1);
  });

  it('writes and removes the cache through the adapter', async () => {
    const storage = fakeStorage();
    const persister = createQueryPersister(storage, options);

    await persister.persistClient(client);
    expect(storage.writes).toBe(1);
    expect(JSON.parse(storage.value as string)).toEqual(client);

    await persister.removeClient();
    expect(storage.value).toBeNull();
  });

  it('rejects a payload that is not a persisted client', () => {
    expect(isValidPersistedClient({ buster: options.buster, timestamp: 1 }, options)).toBe(false);
  });
});
