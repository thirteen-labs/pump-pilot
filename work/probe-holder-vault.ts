import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { desc, isNotNull } from 'drizzle-orm';

import { readServerConfig } from '../src/server/config';
import { closeDatabase, getDatabase } from '../src/server/database/client';
import { marketTokens } from '../src/server/database/schema';
import {
  deriveAssociatedTokenAddress,
  TOKEN_2022_PROGRAM_ADDRESS,
} from '../src/server/market/pump-pda';
import { decodeBondingCurveReserves } from '../src/server/market/pricing';
import { SolanaRpcClient } from '../src/server/market/solana-rpc';

/**
 * Verifies (spec 0019 follow-up) that a Pump.fun bonding curve's token
 * vault is the associated token account of the curve PDA, and that it
 * is the largest token account holding exactly the curve's real token
 * reserves. Holder concentration capture may only exclude the vault
 * once this passes on live data.
 */

if (existsSync('.env')) loadEnvFile('.env');

async function getTokenLargestAccounts(
  endpoint: string,
  mint: string,
): Promise<Array<{ address: string; amount: string }>> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenLargestAccounts',
      params: [mint, { commitment: 'confirmed' }],
    }),
  });
  const envelope = (await response.json()) as {
    result?: { value?: Array<{ address: string; amount: string }> };
    error?: { message: string };
  };
  if (envelope.error) throw new Error(envelope.error.message);
  return envelope.result?.value ?? [];
}

async function main(): Promise<void> {
  const config = readServerConfig();
  const { db } = getDatabase();
  const rpc = new SolanaRpcClient(config.SOLANA_RPC_HTTP_URL);

  const rows = await db
    .select({ mint: marketTokens.mint, bondingCurve: marketTokens.bondingCurve })
    .from(marketTokens)
    .where(isNotNull(marketTokens.bondingCurve))
    .orderBy(desc(marketTokens.firstSeenAt))
    .limit(5);

  console.info(JSON.stringify({ event: 'probe.start', tokens: rows.length }));

  for (const row of rows) {
    const curve = row.bondingCurve!;
    const vaultAta = deriveAssociatedTokenAddress(curve, row.mint, TOKEN_2022_PROGRAM_ADDRESS);
    const [curveAccount, largest] = await Promise.all([
      rpc.getAccountInfoBase64(curve),
      getTokenLargestAccounts(config.SOLANA_RPC_HTTP_URL, row.mint),
    ]);
    if (!curveAccount) {
      console.info(JSON.stringify({ event: 'probe.row', mint: row.mint, result: 'curve-missing' }));
      continue;
    }
    const reserves = decodeBondingCurveReserves(curveAccount.dataBase64);
    const top = largest[0];
    const vaultEntry = largest.find((entry) => entry.address === vaultAta);
    console.info(
      JSON.stringify({
        event: 'probe.row',
        mint: row.mint,
        curve,
        vaultAta,
        complete: reserves.complete,
        realTokenAtomic: reserves.realTokenAtomic.toString(),
        topAddress: top?.address ?? null,
        topAmount: top?.amount ?? null,
        topIsVaultAta: top?.address === vaultAta,
        topAmountMatchesRealReserves: top?.amount === reserves.realTokenAtomic.toString(),
        vaultAmount: vaultEntry?.amount ?? null,
        largestReturned: largest.length,
      }),
    );
  }

  await closeDatabase();
}

void main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Probe failed.');
  await closeDatabase().catch(() => undefined);
  process.exitCode = 1;
});
