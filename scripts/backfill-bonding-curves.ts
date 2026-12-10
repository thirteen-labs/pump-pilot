import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { readServerConfig } from '../src/server/config';
import { getDatabase } from '../src/server/database/client';
import {
  listMarketTokenMintsMissingBondingCurve,
  setMarketTokenBondingCurveIfMissing,
} from '../src/server/market/repository';
import { decodeBondingCurveReserves } from '../src/server/market/pricing';
import { derivePumpBondingCurve } from '../src/server/market/pump-pda';
import { PUMP_PROGRAM_ADDRESS } from '../src/server/market/pump-program';
import { SolanaRpcClient } from '../src/server/market/solana-rpc';

if (existsSync('.env')) loadEnvFile('.env');

const BATCH_LIMIT = 1_000;

/**
 * Backfills `bonding_curve` for tokens ingested before curve capture
 * (migration 0002). The curve is derived as the Pump PDA
 * ["bonding-curve", mint] — verified against a live CreateEvent — and
 * only written after the derived account is confirmed on-chain to be
 * Pump-owned with readable reserve data. `--dry-run` reports without
 * writing. Safe to re-run: rows that already have a curve are skipped.
 */
async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const config = readServerConfig();
  const { db } = getDatabase();
  const rpc = new SolanaRpcClient(config.SOLANA_RPC_HTTP_URL);

  const pending = await listMarketTokenMintsMissingBondingCurve(db, BATCH_LIMIT);
  let verified = 0;
  let updated = 0;

  for (const mint of pending) {
    const bondingCurve = derivePumpBondingCurve(mint);
    const account = await rpc.getAccountInfoBase64(bondingCurve);
    if (!account || account.owner !== PUMP_PROGRAM_ADDRESS) {
      console.info(JSON.stringify({
        level: 'warn',
        event: 'bonding-curve.backfill.skipped',
        mint,
        reason: 'derived account is not owned by the Pump program',
      }));
      continue;
    }
    // Throws when the account data cannot hold reserves; let it surface
    // rather than storing an unverified address.
    decodeBondingCurveReserves(account.dataBase64);
    verified += 1;

    if (!dryRun) {
      const wrote = await setMarketTokenBondingCurveIfMissing(db, mint, bondingCurve);
      if (wrote) updated += 1;
    }
  }

  console.info(JSON.stringify({
    level: 'info',
    event: 'bonding-curve.backfill.complete',
    dryRun,
    pending: pending.length,
    verified,
    updated,
  }));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Bonding-curve backfill failed.');
  process.exitCode = 1;
});
