// Scratch probe 2: find completed bonding curves via memcmp filter
// (real_token_reserves == 0 at offset 24), then check byte 48.
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env')) loadEnvFile('.env');

async function rpc(method, params) {
  const res = await fetch(process.env.SOLANA_RPC_HTTP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return res.json();
}

function fields(data) {
  return {
    len: data.length,
    vToken: data.readBigUInt64LE(8).toString(),
    vSol: data.readBigUInt64LE(16).toString(),
    realToken: data.readBigUInt64LE(24).toString(),
    realSol: data.readBigUInt64LE(32).toString(),
    totalSupply: data.readBigUInt64LE(40).toString(),
    byte48: data[48],
  };
}

const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const scanned = await rpc('getProgramAccounts', [
  PUMP,
  {
    commitment: 'confirmed',
    encoding: 'base64',
    filters: [
      { dataSize: 206 },
      { memcmp: { offset: 24, bytes: '11111111' } }, // 8 zero bytes, base58
    ],
  },
]);
if (scanned.error) {
  console.log('filtered scan error', scanned.error.code, scanned.error.message);
  process.exit(0);
}
const accounts = scanned.result ?? [];
console.log('filtered scan returned', accounts.length, 'accounts');
const cross = {};
for (const acct of accounts) {
  const data = Buffer.from(acct.account.data[0], 'base64');
  const f = fields(data);
  const key = `byte48=${f.byte48} realToken=${f.realToken} realSol>0=${f.realSol !== '0'}`;
  cross[key] = (cross[key] ?? 0) + 1;
  if (cross[key] <= 2) console.log(acct.pubkey, f);
}
console.log('cross-tab:', cross);
