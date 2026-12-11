import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

import { PUMP_PROGRAM_ADDRESS } from './pump-program';

/**
 * Pump.fun bonding-curve PDA derivation.
 *
 * The bonding curve for a mint is the program-derived address of the
 * Pump program with seeds ["bonding-curve", mint]. Verified empirically
 * on 2026-12-10 (`work/probe-pda.mjs`): derivation reproduces the
 * curve address read from a live CreateEvent for the STARSHIP token,
 * and the unit tests pin that known mint → curve pair. Only used to
 * backfill rows ingested before curve capture (migration 0002); new
 * rows record the curve straight from the CreateEvent.
 */

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_INDEX = new Map([...BASE58_ALPHABET].map((char, index) => [char, BigInt(index)]));

export function encodeBase58(bytes: Uint8Array): string {
  let value = bytes.length > 0 ? BigInt(`0x${Buffer.from(bytes).toString('hex')}`) : 0n;
  let encoded = '';
  while (value > 0n) {
    encoded = BASE58_ALPHABET[Number(value % 58n)] + encoded;
    value /= 58n;
  }

  let leadingZeroes = 0;
  while (leadingZeroes < bytes.length && bytes[leadingZeroes] === 0) {
    leadingZeroes += 1;
  }
  return `${'1'.repeat(leadingZeroes)}${encoded}`;
}

export function decodeBase58(text: string): Buffer {
  if (text.length === 0) {
    throw new Error('Base58 value must not be empty.');
  }

  let value = 0n;
  for (const char of text) {
    const digit = BASE58_INDEX.get(char);
    if (digit === undefined) {
      throw new Error('Base58 value contains an invalid character.');
    }
    value = value * 58n + digit;
  }

  let leadingZeroes = 0;
  while (leadingZeroes < text.length && text[leadingZeroes] === '1') {
    leadingZeroes += 1;
  }

  const body: number[] = [];
  while (value > 0n) {
    body.unshift(Number(value % 256n));
    value /= 256n;
  }
  return Buffer.from([...Array.from({ length: leadingZeroes }, () => 0), ...body]);
}

// --- Ed25519 curve membership (a PDA must fall off the curve) ---

const ED25519_P = (1n << 255n) - 19n;

function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let factor = ((base % modulus) + modulus) % modulus;
  let exp = exponent;
  while (exp > 0n) {
    if (exp & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
    exp >>= 1n;
  }
  return result;
}

/** Edwards constant d = -121665 / 121666 (mod p). */
const ED25519_D =
  ((-121665n * modPow(121666n, ED25519_P - 2n, ED25519_P)) % ED25519_P + ED25519_P) % ED25519_P;

function isOnEd25519Curve(bytes: Uint8Array): boolean {
  const yBytes = Buffer.from(bytes);
  yBytes[31] &= 0x7f; // mask the x sign bit; membership only needs y
  let y = 0n;
  for (let i = 31; i >= 0; i -= 1) {
    y = (y << 8n) | BigInt(yBytes[i]);
  }
  const y2 = (y * y) % ED25519_P;
  const u = (y2 - 1n + ED25519_P) % ED25519_P;
  const v = (ED25519_D * y2 + 1n) % ED25519_P;
  const x2 = (u * modPow(v, ED25519_P - 2n, ED25519_P)) % ED25519_P;
  if (x2 === 0n) return true;
  // x^2 is a quadratic residue exactly when the point exists.
  return modPow(x2, (ED25519_P - 1n) / 2n, ED25519_P) === 1n;
}

const PDA_MARKER = Buffer.from('ProgramDerivedAddress', 'utf8');

function decodePublicKey(address: string, label: string): Buffer {
  const bytes = decodeBase58(address);
  if (bytes.length !== 32) {
    throw new Error(`${label} must decode to a 32-byte public key.`);
  }
  return bytes;
}

/**
 * Finds a program-derived address for `seeds` under `programId`: tries
 * bumps 255 down to 0 and returns the first candidate that falls off
 * the Ed25519 curve.
 */
export function findProgramAddress(seeds: readonly Buffer[], programId: string): string {
  const programIdBytes = decodePublicKey(programId, 'Program id');
  for (let bump = 255; bump >= 0; bump -= 1) {
    const candidate = createHash('sha256')
      .update(Buffer.concat([...seeds, Buffer.from([bump]), programIdBytes, PDA_MARKER]))
      .digest();
    if (!isOnEd25519Curve(candidate)) {
      return encodeBase58(candidate);
    }
  }
  throw new Error('No valid PDA bump exists for this mint.');
}

const BONDING_CURVE_SEED = Buffer.from('bonding-curve', 'utf8');

/**
 * Derives the bonding-curve address for `mint`. Throws when the mint is
 * not a 32-byte base58 public key.
 */
export function derivePumpBondingCurve(mint: string): string {
  const mintBytes = decodePublicKey(mint, 'Mint');
  return findProgramAddress([BONDING_CURVE_SEED, mintBytes], PUMP_PROGRAM_ADDRESS);
}

/** SPL Token program (classic token accounts). */
export const TOKEN_PROGRAM_ADDRESS = 'TokenkegQfeZYiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
/** Token-2022 program. Pump.fun mints are Token-2022 accounts (verified
 * on chain 2026-12-11, `work/probe-holder-vault2.ts`), so their bonding
 * curve vaults are ATAs seeded with this program id. */
export const TOKEN_2022_PROGRAM_ADDRESS = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
/** Associated Token Account program (docs.solana.com derivation recipe). */
export const ASSOCIATED_TOKEN_PROGRAM_ADDRESS =
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

/**
 * Derives the associated token account of `wallet` for `mint` under the
 * ATA program with seeds [wallet, token program, mint]. Used to locate
 * a bonding curve's token vault so holder concentration can exclude it
 * (spec 0019 follow-up; verified on chain before any capture relies on
 * it).
 */
export function deriveAssociatedTokenAddress(
  wallet: string,
  mint: string,
  tokenProgramAddress: string = TOKEN_PROGRAM_ADDRESS,
): string {
  return findProgramAddress(
    [
      decodePublicKey(wallet, 'Wallet'),
      decodePublicKey(tokenProgramAddress, 'Token program'),
      decodePublicKey(mint, 'Mint'),
    ],
    ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  );
}
