import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { readServerConfig } from '../src/server/config';
import { getDatabase } from '../src/server/database/client';
import {
  listMarketTokenMintsMissingRiskCapture,
  listMarketTokensMissingHolderCapture,
  setMarketTokenHoldersIfMissing,
  setMarketTokenRiskDataIfMissing,
} from '../src/server/market/repository';
import { SolanaRpcClient } from '../src/server/market/solana-rpc';

if (existsSync('.env')) loadEnvFile('.env');

const BATCH_LIMIT = 1_000;

/**
 * Backfills mint authority, freeze authority, and supply for tokens
 * ingested before risk capture (migration 0004, spec 0019), then holder
 * concentration excluding the bonding-curve vault (migration 0006) for
 * rows with a recorded curve and supply. Reads through the configured
 * RPC and only writes rows that still have no capture timestamp.
 * `--dry-run` reports without writing. Safe to re-run.
 */
async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const config = readServerConfig();
  const { db } = getDatabase();
  const rpc = new SolanaRpcClient(config.SOLANA_RPC_HTTP_URL);

  const pending = await listMarketTokenMintsMissingRiskCapture(db, BATCH_LIMIT);
  let captured = 0;
  let updated = 0;

  for (const mint of pending) {
    const risk = await rpc.getTokenRiskData(mint);
    if (!risk) {
      console.info(JSON.stringify({
        level: 'warn',
        event: 'token-risk.backfill.skipped',
        mint,
        reason: 'mint account missing or unreadable',
      }));
      continue;
    }
    captured += 1;

    if (!dryRun) {
      const wrote = await setMarketTokenRiskDataIfMissing(db, mint, risk);
      if (wrote) updated += 1;
    }
  }

  console.info(JSON.stringify({
    level: 'info',
    event: 'token-risk.backfill.complete',
    dryRun,
    pending: pending.length,
    captured,
    updated,
  }));

  // Holders pass: rows ingested by the risk pass above may now have a
  // supply, so re-query rather than reusing the first list.
  const pendingHolders = await listMarketTokensMissingHolderCapture(db, BATCH_LIMIT);
  let holdersCaptured = 0;
  let holdersUpdated = 0;

  for (const token of pendingHolders) {
    const holders = await rpc.getHolderConcentration(
      token.mint,
      token.bondingCurve,
      token.supplyAtomic,
    );
    if (!holders) {
      console.info(JSON.stringify({
        level: 'warn',
        event: 'token-holders.backfill.skipped',
        mint: token.mint,
        reason: 'largest accounts missing or unreadable',
      }));
      continue;
    }
    holdersCaptured += 1;

    if (!dryRun) {
      const wrote = await setMarketTokenHoldersIfMissing(db, token.mint, holders);
      if (wrote) holdersUpdated += 1;
    }
  }

  console.info(JSON.stringify({
    level: 'info',
    event: 'token-holders.backfill.complete',
    dryRun,
    pending: pendingHolders.length,
    captured: holdersCaptured,
    updated: holdersUpdated,
  }));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Token risk backfill failed.');
  process.exitCode = 1;
});
