// Scratch probe 3: completed bonding curves via getProgramAccountsV2
// with memcmp filter (real_token_reserves == 0 at offset 24).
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
let paginationKey = null;
let pages = 0;
let total = 0;
const cross = {};
const examples = [];

// Bound the probe: at most 20 pages of 1000.
while (pages < 20) {
  const res = await rpc('getProgramAccountsV2', [
    PUMP,
    {
      commitment: 'confirmed',
      encoding: 'base64',
      filters: [
        { dataSize: 206 },
        { memcmp: { offset: 24, bytes: '11111111' } },
      ],
      limit: 1000,
      ...(paginationKey ? { paginationKey } : {}),
    },
  ]);
  if (res.error) {
    console.log('error', res.error.code, res.error.message);
    break;
  }
  const accounts = res.result?.accounts ?? [];
  pages += 1;
  total += accounts.length;
  for (const acct of accounts) {
    const data = Buffer.from(acct.account.data[0], 'base64');
    const f = fields(data);
    const key = `byte48=${f.byte48}`;
    cross[key] = (cross[key] ?? 0) + 1;
    if (examples.length < 4) examples.push({ pubkey: acct.pubkey, ...f });
  }
  paginationKey = res.result?.paginationKey ?? null;
  if (!paginationKey || accounts.length === 0) break;
}
console.log('pages', pages, 'total matched', total, 'paginationKey left:', Boolean(paginationKey));
console.log('cross-tab by byte48:', cross);
for (const e of examples) console.log(e);
