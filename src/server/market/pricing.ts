import { Buffer } from 'node:buffer';

/**
 * Pump.fun bonding-curve spot pricing (features #9/#20 slice).
 *
 * Account layout (verified against a live create transaction on
 * 2026-12-10, see work/probe-bonding.mjs): 8-byte discriminator, then
 * u64 LE fields — virtualTokenReserves at offset 8, virtualSolReserves
 * at offset 16, realTokenReserves at 24, realSolReserves at 32,
 * tokenTotalSupply at 40, and a `complete` bool at offset 48. The
 * completion flag was verified the same day (work/probe-complete*.mjs):
 * every sampled curve with zeroed real reserves had byte 48 set, and
 * completed curves have all reserve fields zeroed at graduation. Spot
 * price is the virtual-reserve ratio: an estimate for display and
 * paper quoting, never an exit-quote guarantee.
 */

export const BONDING_CURVE_MIN_LENGTH = 49;

export type BondingCurveReserves = {
  virtualTokenAtomic: bigint;
  virtualSolLamports: bigint;
  realTokenAtomic: bigint;
  realSolLamports: bigint;
  totalSupplyAtomic: bigint;
  /** True once the curve has graduated (migrated off the bonding curve). */
  complete: boolean;
};

export function decodeBondingCurveReserves(dataBase64: string): BondingCurveReserves {
  const data = Buffer.from(dataBase64, 'base64');
  if (data.length < BONDING_CURVE_MIN_LENGTH) {
    throw new Error('Bonding curve account data is too short.');
  }
  return {
    virtualTokenAtomic: data.readBigUInt64LE(8),
    virtualSolLamports: data.readBigUInt64LE(16),
    realTokenAtomic: data.readBigUInt64LE(24),
    realSolLamports: data.readBigUInt64LE(32),
    totalSupplyAtomic: data.readBigUInt64LE(40),
    complete: data[48] !== 0,
  };
}

/**
 * SOL per whole token as a decimal string (truncated, not rounded) with
 * up to 12 fractional digits: (vSol / 1e9) / (vToken / 10^decimals).
 * Returns null when reserves cannot produce a price.
 */
export function spotSolPerToken(
  reserves: BondingCurveReserves,
  tokenDecimals: number,
): string | null {
  const { virtualTokenAtomic, virtualSolLamports } = reserves;
  if (virtualTokenAtomic <= 0n || virtualSolLamports <= 0n) return null;

  const SCALE = 10n ** 12n;
  const scaled =
    (virtualSolLamports * 10n ** BigInt(tokenDecimals) * SCALE) /
    (virtualTokenAtomic * 1_000_000_000n);
  const whole = scaled / SCALE;
  const fraction = (scaled % SCALE).toString().padStart(12, '0').replace(/0+$/, '');
  return fraction.length > 0 ? `${whole}.${fraction}` : `${whole}`;
}
