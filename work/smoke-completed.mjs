// Scratch smoke helper (local dev DB only): point STARSHIP's row at a
// verified completed bonding curve so the price endpoint's completed
// branch can be exercised live, then restore the original curve.
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';

if (existsSync('.env')) loadEnvFile('.env');
const sql = postgres(process.env.DATABASE_URL, { max: 1 });

const MINT = 'nkriVXcMJF493Qj3jGJGPEyXrPdVNHXCxNXy6wDpump';
const COMPLETED_CURVE = '1C9Y8a7TpRcp6gTF4pShCVSGZ6hXSRYy99a3YPVCsMT';
const ORIGINAL_CURVE = '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc';

const mode = process.argv[2];
if (mode === 'use') {
  await sql`UPDATE market_tokens SET bonding_curve = ${COMPLETED_CURVE} WHERE mint = ${MINT}`;
  console.log('pointed STARSHIP at completed curve', COMPLETED_CURVE);
} else if (mode === 'restore') {
  await sql`UPDATE market_tokens SET bonding_curve = ${ORIGINAL_CURVE} WHERE mint = ${MINT}`;
  console.log('restored STARSHIP bonding curve', ORIGINAL_CURVE);
} else {
  console.log('usage: node work/smoke-completed.mjs use|restore');
  process.exitCode = 1;
}
await sql.end({ timeout: 5 });
