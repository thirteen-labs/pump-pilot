// Scratch probe (public on-chain data only): test whether the Pump.fun
// bonding curve is a PDA of ["bonding-curve", mint] under the Pump
// program, by reproducing STARSHIP's known curve address.
import { createHash } from 'node:crypto';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const INDEX = new Map([...ALPHABET].map((c, i) => [c, BigInt(i)]));

function decode58(text) {
  let value = 0n;
  for (const ch of text) value = value * 58n + INDEX.get(ch);
  let zeros = 0;
  while (zeros < text.length && text[zeros] === '1') zeros++;
  const hex = value === 0n ? '' : value.toString(16).padStart(Math.ceil(value.toString(2).length / 8) * 2, '0');
  const body = hex ? Buffer.from(hex, 'hex') : Buffer.alloc(0);
  // BigInt hex may be odd-length padded above; normalize length:
  const bytes = Buffer.concat([Buffer.alloc(zeros), body]);
  return bytes;
}

function encode58(bytes) {
  let value = bytes.length ? BigInt(`0x${Buffer.from(bytes).toString('hex')}`) : 0n;
  let out = '';
  while (value > 0n) { out = ALPHABET[Number(value % 58n)] + out; value /= 58n; }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  return '1'.repeat(zeros) + out;
}

// Round-trip sanity for our codec.
for (const s of [
  'nkriVXcMJF493Qj3jGJGPEyXrPdVNHXCxNXy6wDpump',
  '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc',
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
]) {
  const bytes = decode58(s);
  console.log('roundtrip', s, bytes.length, encode58(bytes) === s);
}

const ED_P = (1n << 255n) - 19n;
function modPow(base, exp, mod) {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}
const ED_D = ((-121665n * modPow(121666n, ED_P - 2n, ED_P)) % ED_P + ED_P) % ED_P;

function isOnCurve(bytes) {
  const yBytes = Buffer.from(bytes);
  yBytes[31] &= 0x7f; // mask sign bit of x
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(yBytes[i]);
  const y2 = (y * y) % ED_P;
  const u = (y2 - 1n + ED_P) % ED_P;
  const v = (ED_D * y2 + 1n) % ED_P;
  const x2 = (u * modPow(v, ED_P - 2n, ED_P)) % ED_P;
  if (x2 === 0n) return true;
  return modPow(x2, (ED_P - 1n) / 2n, ED_P) === 1n;
}

const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const programId = decode58(PUMP_PROGRAM);
const marker = Buffer.from('ProgramDerivedAddress', 'utf8');

function findPda(seeds) {
  for (let bump = 255; bump >= 0; bump--) {
    const hash = createHash('sha256')
      .update(Buffer.concat([...seeds, Buffer.from([bump]), programId, marker]))
      .digest();
    if (!isOnCurve(hash)) return { address: encode58(hash), bump };
  }
  return null;
}

const mint = 'nkriVXcMJF493Qj3jGJGPEyXrPdVNHXCxNXy6wDpump';
const expected = '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc';
const mintBytes = decode58(mint);
console.log('mint bytes len', mintBytes.length);

const variants = {
  '["bonding-curve", mint]': [Buffer.from('bonding-curve'), mintBytes],
  '[mint, "bonding-curve"]': [mintBytes, Buffer.from('bonding-curve')],
  '["bonding_curve", mint]': [Buffer.from('bonding_curve'), mintBytes],
};
for (const [label, seeds] of Object.entries(variants)) {
  const pda = findPda(seeds);
  console.log(label, '->', pda, pda?.address === expected ? 'MATCHES known curve' : '');
}
