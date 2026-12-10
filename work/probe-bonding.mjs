// Scratch probe (public on-chain data only): identify bonding-curve field
// in a real Pump.fun CreateEvent and decode its reserves.
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';

if (existsSync('.env')) loadEnvFile('.env');
const sql = postgres(process.env.DATABASE_URL, { max: 1 });

const [event] = await sql`
  SELECT signature, mint FROM market_events ORDER BY processed_at DESC LIMIT 1`;
console.log('event', event);
await sql.end({ timeout: 5 });

async function rpc(method, params) {
  const res = await fetch(process.env.SOLANA_RPC_HTTP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return res.json();
}

const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const tx = await rpc('getTransaction', [
  event.signature,
  { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 1 },
]);
const logs = tx.result?.meta?.logMessages ?? [];
const dataLine = logs.find((l) => l.startsWith('Program data: '));
const payload = Buffer.from(dataLine.slice('Program data: '.length), 'base64');
console.log('payload len', payload.length, 'disc', payload.subarray(0, 8).toString('hex'));

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(bytes) {
  let v = BigInt(`0x${Buffer.from(bytes).toString('hex') || '0'}`);
  let out = '';
  while (v > 0n) { out = ALPHABET[Number(v % 58n)] + out; v /= 58n; }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  return '1'.repeat(zeros) + out;
}

let off = 8;
function readStr() {
  const len = payload.readUInt32LE(off); off += 4;
  const s = payload.subarray(off, off + len).toString('utf8'); off += len;
  return s;
}
console.log('name', readStr());
console.log('symbol', readStr());
console.log('uri', readStr());
function readKey(label) {
  const k = b58(payload.subarray(off, off + 32)); off += 32;
  console.log(label, k);
  return k;
}
const mint = readKey('mint          ');
const cand1 = readKey('skip32 #1     ');
const cand2 = readKey('skip32 #2     ');
const creator = readKey('creator       ');
console.log('ts', payload.readBigInt64LE(off).toString()); off += 8;
const rest1 = b58(payload.subarray(off, off + 32)); console.log('skip32 #3     ', rest1); off += 32;
const rest2 = b58(payload.subarray(off, off + 32)); console.log('skip32 #4     ', rest2); off += 32;
console.log('byte', payload.readUInt8(off)); off += 1;
console.log('byte', payload.readUInt8(off)); off += 1;
const rest3 = b58(payload.subarray(off, off + 32)); console.log('skip32 #5     ', rest3); off += 32;
console.log('u64', payload.readBigUInt64LE(off).toString()); off += 8;
console.log('remaining', payload.length - off, 'tail hex', payload.subarray(off).toString('hex'));

for (const [label, addr] of [['mint', mint], ['skip32#1', cand1], ['skip32#2', cand2], ['skip32#3', rest1], ['skip32#4', rest2], ['skip32#5', rest3]]) {
  const info = await rpc('getAccountInfo', [addr, { encoding: 'base64' }]);
  const v = info.result?.value;
  if (!v) { console.log(label, addr, 'NOT FOUND'); continue; }
  const data = Buffer.from(v.data[0], 'base64');
  const u64s = [];
  for (let i = 8; i + 8 <= Math.min(data.length, 8 + 40); i += 8) u64s.push(data.readBigUInt64LE(i).toString());
  console.log(label, addr, 'owner=', v.owner, 'len=', data.length, 'u64s@8..=', u64s.join(','));
}

const mintInfo = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);
console.log('mint parsed decimals:', mintInfo.result?.value?.data?.parsed?.info?.decimals);
console.log('isPump cand1?', cand1, 'cand2?', cand2);
