import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from './schema';

export type MarketDatabase = PostgresJsDatabase<typeof schema>;

export function createDatabase(databaseUrl: string) {
  const client = postgres(databaseUrl, {
    max: 10,
    connect_timeout: 10,
    idle_timeout: 20,
    prepare: false,
  });

  return {
    client,
    db: drizzle(client, { schema }),
  };
}

let database: ReturnType<typeof createDatabase> | undefined;

export function getDatabase(): ReturnType<typeof createDatabase> {
  if (database) return database;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required by the server.');
  }
  database = createDatabase(databaseUrl);
  return database;
}

export async function closeDatabase(): Promise<void> {
  if (!database) return;
  const current = database;
  database = undefined;
  await current.client.end({ timeout: 5 });
}
