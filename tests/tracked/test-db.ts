import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { describe } from 'vitest';

import { createDatabase, type MarketDatabase } from '../../src/server/database/client';
import { users } from '../../src/server/database/schema';

/**
 * Gated stateful tests (spec 0020 review major): they run against a
 * real Postgres only when DATABASE_URL is configured (env or the
 * repo `.env`), and skip cleanly otherwise so `npm run test:logic`
 * stays green on machines without a database.
 */
function urlFromDotEnv(): string | null {
  if (!existsSync('.env')) return null;
  const line = readFileSync('.env', 'utf8')
    .split(/\r?\n/)
    .find((entry) => entry.startsWith('DATABASE_URL='));
  const value = line?.slice('DATABASE_URL='.length).trim().replace(/^"|"$/g, '');
  return value ? value : null;
}

export const testDatabaseUrl: string | null =
  process.env.DATABASE_URL ?? process.env.TRACKED_TEST_DATABASE_URL ?? urlFromDotEnv();

/** `describe` when a database is configured, `describe.skip` otherwise. */
export const describeWithDb = testDatabaseUrl ? describe : describe.skip;

export interface TestDb {
  db: MarketDatabase;
  close: () => Promise<void>;
}

export function openTestDb(): TestDb {
  const { client, db } = createDatabase(testDatabaseUrl!);
  return {
    db,
    close: async () => {
      await client.end({ timeout: 5 });
    },
  };
}

export async function createTestUser(db: MarketDatabase): Promise<string> {
  const [user] = await db
    .insert(users)
    .values({ email: `tracked-test-${randomUUID()}@example.invalid`, passwordHash: 'test-only' })
    .returning({ id: users.id });
  return user!.id;
}

export async function deleteTestUser(db: MarketDatabase, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}
