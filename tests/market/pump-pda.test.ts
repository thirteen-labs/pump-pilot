import { describe, expect, it } from 'vitest';

import {
  decodeBase58,
  deriveAssociatedTokenAddress,
  derivePumpBondingCurve,
  encodeBase58,
  TOKEN_2022_PROGRAM_ADDRESS,
} from '../../src/server/market/pump-pda';

describe('base58 codec', () => {
  it('round-trips public keys including leading zero bytes', () => {
    for (const value of [
      'nkriVXcMJF493Qj3jGJGPEyXrPdVNHXCxNXy6wDpump',
      '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc',
      '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
      '11111111111111111111111111111111',
    ]) {
      expect(encodeBase58(decodeBase58(value))).toBe(value);
    }
    expect(decodeBase58('11111111111111111111111111111111')).toHaveLength(32);
  });

  it('rejects invalid characters and empty input', () => {
    expect(() => decodeBase58('')).toThrow('empty');
    expect(() => decodeBase58('0OIl')).toThrow('invalid character');
  });
});

describe('derivePumpBondingCurve', () => {
  it('reproduces the curve address from a live CreateEvent (STARSHIP)', () => {
    // Known pair read on-chain on 2026-12-10: the curve below is the
    // account named by the token's own create transaction.
    expect(
      derivePumpBondingCurve('nkriVXcMJF493Qj3jGJGPEyXrPdVNHXCxNXy6wDpump'),
    ).toBe('3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc');
  });

  it('derives a second curve that the backfill verified on-chain', () => {
    // Derived during the 2026-12-10 backfill, then confirmed Pump-owned
    // with readable reserves via RPC before the row was written.
    expect(
      derivePumpBondingCurve('J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump'),
    ).toBe('9N4ftG1aSgH2hnTGHd5z4b5yL4EaPt3reuQy9U5pETZj');
  });

  it('is deterministic', () => {
    const mint = 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump';
    expect(derivePumpBondingCurve(mint)).toBe(derivePumpBondingCurve(mint));
  });

  it('rejects mints that do not decode to 32 bytes', () => {
    expect(() => derivePumpBondingCurve('1111')).toThrow('32-byte');
    expect(() => derivePumpBondingCurve('not-base58-0')).toThrow();
  });
});

describe('deriveAssociatedTokenAddress', () => {
  it('derives the bonding-curve vault seen on-chain (Token-2022 ATA)', () => {
    // Verified 2026-12-11 (work/probe-holder-vault.ts): for this mint the
    // vault ATA below is the #1 largest token account and its token
    // account owner is the bonding curve. Pump.fun mints are Token-2022,
    // so the ATA seed uses the Token-2022 program id.
    expect(
      deriveAssociatedTokenAddress(
        'EwxUL662vht2akJyQABXXChZwuoGGZoisTm67VqTH8dq',
        '5UYNJccpDw2182ybhfSojEbs9S4rUy5zen8DYhFGpump',
        TOKEN_2022_PROGRAM_ADDRESS,
      ),
    ).toBe('Egqto6Z1V3HVLyzxpi3bChWxgrWjFjsYxbBEEtY8sdTv');
  });

  it('differs between the classic and Token-2022 seeds', () => {
    const wallet = 'EwxUL662vht2akJyQABXXChZwuoGGZoisTm67VqTH8dq';
    const mint = '5UYNJccpDw2182ybhfSojEbs9S4rUy5zen8DYhFGpump';
    expect(deriveAssociatedTokenAddress(wallet, mint)).not.toBe(
      deriveAssociatedTokenAddress(wallet, mint, TOKEN_2022_PROGRAM_ADDRESS),
    );
  });
});
