// Scratch probe: locate the mint pubkey inside a completed bonding
// curve account (1C9Y8a7TpRcp6gTF4pShCVSGZ6hXSRYy99a3YPVCsMT, sampled
// 2026-12-10) by testing chunk candidates against PDA derivation.
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { derivePumpBondingCurve, encodeBase58 } from '../src/server/market/pump-pda';
import { SolanaRpcClient } from '../src/server/market/solana-rpc';
import { readServerConfig } from '../src/server/config';

if (existsSync('.env')) loadEnvFile('.env');

const CURVE = '1C9Y8a7TpRcp6gTF4pShCVSGZ6hXSRYy99a3YPVCsMT';

async function main(): Promise<void> {
  const rpc = new SolanaRpcClient(readServerConfig().SOLANA_RPC_HTTP_URL);
  const account = await rpc.getAccountInfoBase64(CURVE);
  if (!account) throw new Error('curve account not found');
  const data = Buffer.from(account.dataBase64, 'base64');
  console.log('len', data.length, 'byte48', data[48]);

  for (let offset = 49; offset + 32 <= data.length; offset += 1) {
    const candidate = encodeBase58(data.subarray(offset, offset + 32));
    try {
      if (derivePumpBondingCurve(candidate) === CURVE) {
        console.log('mint found at offset', offset, candidate);
        return;
      }
    } catch {
      // not a 32-byte-decodable candidate; keep scanning
    }
  }
  console.log('no mint chunk matched');
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'probe failed');
  process.exitCode = 1;
});
