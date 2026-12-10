import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';
if (existsSync('.env')) loadEnvFile('.env');
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const rows = await sql`
  SELECT column_name, is_nullable FROM information_schema.columns
  WHERE table_name = 'market_tokens' AND column_name = 'bonding_curve'`;
console.log(rows);
const tokens = await sql`SELECT mint, bonding_curve FROM market_tokens`;
console.log(tokens);
// Backfill the STARSHIP row with the bonding curve verified on-chain by
// work/probe-bonding.mjs (local dev DB only).
await sql`
  UPDATE market_tokens
  SET bonding_curve = '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc'
  WHERE mint = 'nkriVXcMJF493Qj3jGJGPEyXrPdVNHXCxNXy6wDpump'`;
console.log('backfilled STARSHIP bonding_curve');
await sql.end({ timeout: 5 });
