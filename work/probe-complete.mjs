// Scratch probe (public on-chain data only): dump bonding-curve layout
// fields for known active curves, then scan Pump program accounts
// (206 bytes) for the completion pattern (candidate bool at offset 48).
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

const KNOWN = {
  STARSHIP: '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc',
  J7Dw: '9N4ftG1aSgH2hnTGHd5z4b5yL4EaPt3reuQy9U5pETZj',
  CXeL: '7hpxirU9rWAZ3RVZrvoXkBuHax4tEC6CfWhWSvAm6mMF',
};
for (const [label, addr] of Object.entries(KNOWN)) {
  const info = await rpc('getAccountInfo', [addr, { encoding: 'base64' }]);
  const data = Buffer.from(info.result.value.data[0], 'base64');
  console.log(label, fields(data));
}

// Scan: every Pump-owned 206-byte bonding-curve account the RPC returns.
const scanned = await rpc('getProgramAccounts', [
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
  { commitment: 'confirmed', encoding: 'base64', filters: [{ dataSize: 206 }] },
]);
if (scanned.error) {
  console.log('scan error', scanned.error.code, scanned.error.message);
  process.exit(0);
}
const accounts = scanned.result ?? [];
console.log('scan returned', accounts.length, 'accounts');

let byte48Ones = 0;
let realZero = 0;
let bothCases = { byte1Real0: 0, byte1RealPos: 0, byte0Real0: 0, byte0RealPos: 0 };
const examples = [];
for (const acct of accounts) {
  const data = Buffer.from(acct.account.data[0], 'base64');
  if (data.length < 49) continue;
  const f = fields(data);
  const byte1 = f.byte48 === 1;
  const r0 = f.realToken === '0';
  if (byte1) byte48Ones++;
  if (r0) realZero++;
  const key = `byte${byte1 ? 1 : 0}Real${r0 ? 0 : 'Pos'}`;
  bothCases[key] = (bothCases[key] ?? (key === 'byte1Real0' ? {} : 0)) && bothCases[key] + 1 || bothCases[key] + 1;
  if ((byte1 || r0) && examples.length < 5) {
    examples.push({ pubkey: acct.pubkey, ...f });
  }
}
console.log('byte48==1:', byte48Ones, 'realToken==0:', realZero);
console.log('cross-tab (recomputed cleanly):');
const cross = {};
for (const acct of accounts) {
  const data = Buffer.from(acct.account.data[0], 'base64');
  if (data.length < 49) continue;
  const key = `byte48=${data[48] === 1 ? 1 : 0} realTokenZero=${data.readBigUInt64LE(24) === 0n}`;
  cross[key] = (cross[key] ?? 0) + 1;
}
console.log(cross);
console.log('examples of byte48=1 or realToken=0:');
for (const e of examples) console.log(e);
