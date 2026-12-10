import { Buffer } from 'node:buffer';

import { describe, expect, it } from 'vitest';

import {
  estimateSolForTokenAtomic,
  estimateTokenAtomicForSol,
  TokenPriceSchema,
  type TokenPrice,
} from '../../src/features/market/price';
import {
  decodeBondingCurveReserves,
  spotSolPerToken,
  type BondingCurveReserves,
} from '../../src/server/market/pricing';

function bondingCurveBase64(
  virtualTokenAtomic: bigint,
  virtualSolLamports: bigint,
  complete = false,
): string {
  const data = Buffer.alloc(206);
  data.writeBigUInt64LE(virtualTokenAtomic, 8);
  data.writeBigUInt64LE(virtualSolLamports, 16);
  data.writeBigUInt64LE(793100000000000n, 24);
  data.writeBigUInt64LE(6n, 32);
  data.writeBigUInt64LE(1000000000000000n, 40);
  data[48] = complete ? 1 : 0;
  return data.toString('base64');
}

function reserves(overrides: Partial<BondingCurveReserves> = {}): BondingCurveReserves {
  return {
    virtualTokenAtomic: 1000n,
    virtualSolLamports: 1_000_000_000n,
    realTokenAtomic: 793100000000000n,
    realSolLamports: 6n,
    totalSupplyAtomic: 1000000000000000n,
    complete: false,
    ...overrides,
  };
}

describe('decodeBondingCurveReserves', () => {
  it('reads every reserve field at its verified offset', () => {
    expect(decodeBondingCurveReserves(bondingCurveBase64(1073000000000000n, 30000000006n))).toEqual({
      virtualTokenAtomic: 1073000000000000n,
      virtualSolLamports: 30000000006n,
      realTokenAtomic: 793100000000000n,
      realSolLamports: 6n,
      totalSupplyAtomic: 1000000000000000n,
      complete: false,
    });
  });

  it('reads the completion flag at offset 48', () => {
    expect(decodeBondingCurveReserves(bondingCurveBase64(0n, 0n, true)).complete).toBe(true);
  });

  it('rejects account data shorter than the reserve fields', () => {
    expect(() => decodeBondingCurveReserves(Buffer.alloc(24).toString('base64'))).toThrow(
      'too short',
    );
  });
});

describe('spotSolPerToken', () => {
  it('computes SOL per whole token from the virtual-reserve ratio', () => {
    // 1 SOL against 1000 whole tokens (0 decimals) = 0.001 SOL each.
    expect(spotSolPerToken(reserves(), 0)).toBe('0.001');
  });

  it('matches the launch reserves observed on-chain for a 6-decimal token', () => {
    const spot = spotSolPerToken(
      reserves({ virtualTokenAtomic: 1073000000000000n, virtualSolLamports: 30000000006n }),
      6,
    );
    expect(spot).not.toBeNull();
    const expected = 30.000000006 / 1_073_000_000;
    // The display string truncates at 12 fractional digits, which costs
    // ~3.5e-5 relative precision at launch-scale prices (~2.8e-8 SOL).
    expect(Math.abs(Number(spot) - expected) / expected).toBeLessThan(1e-4);
    expect(Number(spot)).toBeLessThanOrEqual(expected);
    expect(spot).toMatch(/^0\.0000000279/);
  });

  it('scales by token decimals', () => {
    const curve = reserves({
      virtualTokenAtomic: 2_000_000_000_000n,
      virtualSolLamports: 2_000_000_000n,
    });
    // 2 SOL / 2,000,000 whole tokens at 6 decimals.
    expect(spotSolPerToken(curve, 6)).toBe('0.000001');
    // The same atomic amount at 0 decimals is 2 trillion whole tokens.
    expect(spotSolPerToken(curve, 0)).toBe('0.000000000001');
  });

  it('returns null when either reserve is zero', () => {
    expect(spotSolPerToken(reserves({ virtualTokenAtomic: 0n, virtualSolLamports: 5n }), 6)).toBeNull();
    expect(spotSolPerToken(reserves({ virtualTokenAtomic: 5n, virtualSolLamports: 0n }), 6)).toBeNull();
  });
});

function freshPrice(overrides: Partial<TokenPrice> = {}): TokenPrice {
  return {
    mint: 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump',
    status: 'fresh',
    spotSolPerToken: '0.000001',
    tokenDecimals: 6,
    virtualSolLamports: '2000000000',
    virtualTokenAtomic: '2000000000000',
    bondingCurve: '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc',
    observedAt: '2026-12-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('paper quote estimators', () => {
  it('estimates token atomic units for SOL at the spot ratio (floor)', () => {
    // 1 SOL of 2 SOL reserves -> half the 2e12 atomic supply.
    expect(estimateTokenAtomicForSol(freshPrice(), 1_000_000_000n)).toBe(1_000_000_000_000n);
    expect(estimateTokenAtomicForSol(freshPrice(), 3n)).toBe(3_000n);
  });

  it('estimates SOL lamports for token atomic units at the spot ratio (floor)', () => {
    expect(estimateSolForTokenAtomic(freshPrice(), 500_000_000_000n)).toBe(500_000_000n);
    expect(estimateSolForTokenAtomic(freshPrice(), 1n)).toBe(0n);
  });

  it('returns null for unavailable prices and zero reserves', () => {
    const unavailable = freshPrice({
      status: 'unavailable',
      spotSolPerToken: null,
      tokenDecimals: null,
      virtualSolLamports: null,
      virtualTokenAtomic: null,
    });
    expect(estimateTokenAtomicForSol(unavailable, 1_000_000_000n)).toBeNull();
    expect(estimateSolForTokenAtomic(unavailable, 1n)).toBeNull();
    const completed = freshPrice({ status: 'completed', spotSolPerToken: null });
    expect(estimateTokenAtomicForSol(completed, 1_000_000_000n)).toBeNull();
    expect(estimateSolForTokenAtomic(completed, 1n)).toBeNull();
    expect(estimateTokenAtomicForSol(freshPrice({ virtualSolLamports: '0' }), 1n)).toBeNull();
    expect(estimateSolForTokenAtomic(freshPrice({ virtualTokenAtomic: '0' }), 1n)).toBeNull();
  });
});

describe('TokenPriceSchema', () => {
  it('rejects non-numeric reserve strings', () => {
    const parsed = TokenPriceSchema.safeParse(
      freshPrice({ virtualSolLamports: 'not-a-number' }),
    );
    expect(parsed.success).toBe(false);
  });
});
