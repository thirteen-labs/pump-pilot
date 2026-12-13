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
const databaseUrl = environment.data.DATABASE_URL;

async function main() {
  const sql = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 10,
    prepare: false,
  });

  try {
    const migrations = [
      '0001_market_discovery.sql',
      '0002_bonding_curve.sql',
      '0003_auth.sql',
      '0004_token_risk_capture.sql',
      '0005_paper_trading.sql',
      '0006_token_holders.sql',
      '0007_live_wallet.sql',
      '0008_tracked_wallets.sql',
      '0009_live_orders.sql',
    ];
    await sql.begin(async (transaction) => {
      for (const file of migrations) {
        const migration = await readFile(path.join(process.cwd(), 'drizzle', file), 'utf8');
        await transaction.unsafe(migration);
      }
    });
    console.info('Market discovery schema migration applied.');
  } finally {
    await sql.end({ timeout: 5 });
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Migration failed.');
  process.exitCode = 1;
});
