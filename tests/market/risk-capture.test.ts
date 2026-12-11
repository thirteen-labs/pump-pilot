import { describe, expect, it } from 'vitest';

import {
  parseHolderConcentration,
  parseTokenRiskData,
} from '../../src/server/market/risk-capture';

const AUTHORITY = 'CreatorAddress1111111111111111111111111';

describe('parseTokenRiskData', () => {
  it('keeps revoked authorities as nulls alongside the supply', () => {
    expect(parseTokenRiskData({
      decimals: 6,
      mintAuthority: null,
      freezeAuthority: null,
      supply: '1000000000000000',
      isInitialized: true,
    })).toEqual({
      mintAuthority: null,
      freezeAuthority: null,
      supplyAtomic: '1000000000000000',
    });
  });

  it('keeps retained authorities as addresses', () => {
    expect(parseTokenRiskData({
      decimals: 6,
      mintAuthority: AUTHORITY,
      freezeAuthority: AUTHORITY,
      supply: '42',
    })).toEqual({
      mintAuthority: AUTHORITY,
      freezeAuthority: AUTHORITY,
      supplyAtomic: '42',
    });
  });

  it('rejects unreadable mint info instead of guessing values', () => {
    expect(parseTokenRiskData(null)).toBeNull();
    expect(parseTokenRiskData({ supply: 'not-a-number' })).toBeNull();
    expect(parseTokenRiskData({ mintAuthority: 'short', supply: '1' })).toBeNull();
    expect(parseTokenRiskData('pump')).toBeNull();
  });
});

const VAULT = 'Egqto6Z1V3HVLyzxpi3bChWxgrWjFjsYxbBEEtY8sdTv';
const HOLDER_A = 'CreatorAddress1111111111111111111111111';
const HOLDER_B = 'SecondHolderAddress111111111111111111111';

describe('parseHolderConcentration', () => {
  it('excludes the bonding-curve vault and floors the top share', () => {
    // Vault holds 90%, next holder 333333 of 1e6 supply -> 3333 bps floored.
    expect(
      parseHolderConcentration(
        [
          { address: VAULT, amountAtomic: '900000' },
          { address: HOLDER_A, amountAtomic: '333333' },
          { address: HOLDER_B, amountAtomic: '100' },
        ],
        [VAULT],
        '1000000',
      ),
    ).toEqual({ topHolderShareBps: 3333, largestAccountsReturned: 3, vaultExcluded: true });
  });

  it('reports a zero share when only the vault holds the token', () => {
    expect(
      parseHolderConcentration([{ address: VAULT, amountAtomic: '1000000' }], [VAULT], '1000000'),
    ).toEqual({ topHolderShareBps: 0, largestAccountsReturned: 1, vaultExcluded: true });
  });

  it('clamps a holder reported above supply at 100%', () => {
    expect(
      parseHolderConcentration([{ address: HOLDER_A, amountAtomic: '2000000' }], [VAULT], '1000000'),
    ).toEqual({ topHolderShareBps: 10_000, largestAccountsReturned: 1, vaultExcluded: false });
  });

  it('rejects unreadable input instead of guessing', () => {
    expect(parseHolderConcentration([], [VAULT], '0')).toBeNull();
    expect(parseHolderConcentration([], [VAULT], 'abc')).toBeNull();
    expect(
      parseHolderConcentration([{ address: 'short', amountAtomic: '1' }], [VAULT], '100'),
    ).toBeNull();
    expect(
      parseHolderConcentration([{ address: HOLDER_A, amountAtomic: '-5' }], [VAULT], '100'),
    ).toBeNull();
  });
});
