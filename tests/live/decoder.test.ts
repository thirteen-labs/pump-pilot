import { describe, expect, it } from 'vitest';

import type { WalletChainTransaction } from '../../src/server/market/solana-rpc';
import { decodeWalletTransaction } from '../../src/server/live/decoder';

const WALLET = '11111111111111111111111111111112';
const OTHER = '11111111111111111111111111111113';
const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const MINT_B = 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump';
const WSOL = 'So11111111111111111111111111111111111111112';
const FEE = 5_000n;
const SOL = 1_000_000_000n;

function tx(overrides: Partial<WalletChainTransaction> = {}): WalletChainTransaction {
  return {
    slot: 100,
    blockTime: 1_700_000_000,
    failed: false,
    accountKeys: [WALLET],
    feeLamports: FEE,
    preBalancesLamports: [10n * SOL],
    postBalancesLamports: [10n * SOL],
    preTokenBalances: [],
    postTokenBalances: [],
    ...overrides,
  };
}

function token(mint: string, amountAtomic: string, owner = WALLET) {
  return { mint, owner, amountAtomic, decimals: 6 };
}

describe('decodeWalletTransaction', () => {
  it('classifies a single-mint inflow paid in SOL as a buy and strips the fee', () => {
    const movements = decodeWalletTransaction(
      tx({
        postBalancesLamports: [10n * SOL - SOL - FEE],
        postTokenBalances: [token(MINT, '1000000')],
      }),
      WALLET,
    );
    expect(movements).toHaveLength(2);
    const buy = movements!.find((m) => m.activityType === 'buy');
    expect(buy).toMatchObject({
      normalizedMint: MINT,
      quantityDeltaAtomic: '1000000',
      valueSolLamports: SOL.toString(),
    });
    const fee = movements!.find((m) => m.activityType === 'network_fee');
    expect(fee?.quantityDeltaAtomic).toBe((-FEE).toString());
  });

  it('classifies a single-mint outflow settled in SOL as a sell', () => {
    const movements = decodeWalletTransaction(
      tx({
        preTokenBalances: [token(MINT, '2000000')],
        postTokenBalances: [token(MINT, '1000000')],
        postBalancesLamports: [10n * SOL + 2n * SOL - FEE],
      }),
      WALLET,
    );
    const sell = movements!.find((m) => m.activityType === 'sell');
    expect(sell).toMatchObject({
      quantityDeltaAtomic: '-1000000',
      valueSolLamports: (2n * SOL).toString(),
    });
  });

  it('folds wrapped-SOL settlement into the gross buy consideration', () => {
    const movements = decodeWalletTransaction(
      tx({
        postBalancesLamports: [10n * SOL - FEE],
        preTokenBalances: [token(WSOL, '1000000000')],
        postTokenBalances: [token(MINT, '500000')],
      }),
      WALLET,
    );
    const buy = movements!.find((m) => m.activityType === 'buy');
    expect(buy?.valueSolLamports).toBe(SOL.toString());
    expect(movements!.some((m) => m.normalizedMint === WSOL)).toBe(false);
  });

  it('records only the network fee for a pure wrap', () => {
    const movements = decodeWalletTransaction(
      tx({
        postBalancesLamports: [10n * SOL - SOL - FEE],
        postTokenBalances: [token(WSOL, '1000000000')],
      }),
      WALLET,
    );
    expect(movements!.map((m) => m.activityType)).toEqual(['network_fee']);
  });

  it('records token-for-token swaps as unknown-basis transfers', () => {
    const movements = decodeWalletTransaction(
      tx({
        postBalancesLamports: [10n * SOL - FEE],
        preTokenBalances: [token(MINT_B, '1000000')],
        postTokenBalances: [token(MINT, '500000')],
      }),
      WALLET,
    );
    const transfers = movements!.filter((m) => m.activityType.startsWith('transfer'));
    expect(transfers).toHaveLength(2);
    expect(transfers.every((m) => m.valueSolLamports === null)).toBe(true);
  });

  it('records a plain SOL receipt as transfer_in plus fee only when payer', () => {
    const movements = decodeWalletTransaction(
      tx({ postBalancesLamports: [10n * SOL + SOL - FEE] }),
      WALLET,
    );
    expect(movements!.find((m) => m.normalizedMint === 'SOL')).toMatchObject({
      activityType: 'transfer_in',
      quantityDeltaAtomic: SOL.toString(),
    });
  });

  it('does not charge the network fee when the wallet is not the fee payer', () => {
    const movements = decodeWalletTransaction(
      tx({
        accountKeys: [OTHER, WALLET],
        preBalancesLamports: [0n, 10n * SOL],
        postBalancesLamports: [0n, 11n * SOL],
      }),
      WALLET,
    );
    expect(movements!.map((m) => m.activityType)).toEqual(['transfer_in']);
    expect(movements![0]!.valueSolLamports).toBeNull();
  });

  it('ignores token movement on failed transactions but keeps the fee', () => {
    const movements = decodeWalletTransaction(
      tx({
        failed: true,
        postBalancesLamports: [10n * SOL - FEE],
        postTokenBalances: [token(MINT, '1000000')],
      }),
      WALLET,
    );
    expect(movements!.map((m) => m.activityType)).toEqual(['network_fee']);
  });

  it('returns null without a block time so the sync marks incomplete', () => {
    expect(decodeWalletTransaction(tx({ blockTime: null }), WALLET)).toBeNull();
  });

  it('ignores balances owned by other accounts', () => {
    const movements = decodeWalletTransaction(
      tx({
        postBalancesLamports: [10n * SOL - FEE],
        postTokenBalances: [token(MINT, '1000000', OTHER)],
      }),
      WALLET,
    );
    expect(movements!.map((m) => m.activityType)).toEqual(['network_fee']);
  });
});
