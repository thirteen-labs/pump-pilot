import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';
import { z } from 'zod';

if (existsSync('.env')) loadEnvFile('.env');

const environment = z.object({ DATABASE_URL: z.string().url() }).safeParse(process.env);
if (!environment.success) {
  throw new Error('DATABASE_URL must be set to run database migrations.');
}

const sql = postgres(environment.data.DATABASE_URL, {
  max: 1,
  connect_timeout: 10,
  prepare: false,
});

try {
  const migration = await readFile(
    path.join(process.cwd(), 'drizzle', '0001_market_discovery.sql'),
    'utf8',
  );
  await sql.begin(async (transaction) => {
    await transaction.unsafe(migration);
  });
  console.info('Market discovery schema migration applied.');
} finally {
  await sql.end({ timeout: 5 });
}
