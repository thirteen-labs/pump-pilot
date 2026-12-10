import { describe, expect, it } from 'vitest';

import {
  EMPTY_PAPER_WALLET,
  applyWalletTransaction,
  formatLamportsToSol,
  formatSolAmount,
  parseSolToLamports,
  parseStoredPaperWallet,
  readPaperWallet,
  savePaperWallet,
  type PaperWallet,
  type PaperWalletStore,
} from '../../src/features/portfolio/wallet';

const META = { id: 'tx-1', occurredAt: '2026-12-10T12:00:00.000Z' };

function walletWith(balanceLamports: string, transactions: PaperWallet['transactions'] = []): PaperWallet {
  return { balanceLamports, transactions };
}

describe('parseSolToLamports', () => {
  it('parses whole and fractional SOL amounts without float math', () => {
    expect(parseSolToLamports('1')).toEqual({ ok: true, lamports: 1_000_000_000n });
    expect(parseSolToLamports('1.5')).toEqual({ ok: true, lamports: 1_500_000_000n });
    expect(parseSolToLamports('.5')).toEqual({ ok: true, lamports: 500_000_000n });
    expect(parseSolToLamports(' 2.25 ')).toEqual({ ok: true, lamports: 2_250_000_000n });
    expect(parseSolToLamports('0.000000001')).toEqual({ ok: true, lamports: 1n });
  });

  it('rejects empty, negative, non-decimal, over-precise, and zero amounts', () => {
    for (const input of ['', '   ', '-1', '1e3', '1,5', 'abc', '.', '1.2.3', '0', '0.0']) {
      const result = parseSolToLamports(input);
      expect(result.ok, input).toBe(false);
    }
    expect(parseSolToLamports('0.0000000001')).toEqual({
      ok: false,
      error: 'Use at most 9 decimal places.',
    });
    expect(parseSolToLamports('-1')).toEqual({ ok: false, error: 'Amount cannot be negative.' });
    expect(parseSolToLamports('')).toEqual({ ok: false, error: 'Enter an amount in SOL.' });
    expect(parseSolToLamports('0')).toEqual({
      ok: false,
      error: 'Amount must be greater than 0 SOL.',
    });
  });
});

describe('formatLamportsToSol', () => {
  it('formats lamports with trailing zeros trimmed', () => {
    expect(formatLamportsToSol(0n)).toBe('0');
    expect(formatLamportsToSol(1n)).toBe('0.000000001');
    expect(formatLamportsToSol(1_500_000_000n)).toBe('1.5');
    expect(formatLamportsToSol('10000000000')).toBe('10');
    expect(formatSolAmount(2_250_000_000n)).toBe('2.25 SOL');
  });
});

describe('applyWalletTransaction', () => {
  it('deposit adds funds and records the transaction without mutating the input', () => {
    const before = walletWith('0');
    const result = applyWalletTransaction(before, 'deposit', 1_500_000_000n, META);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.wallet.balanceLamports).toBe('1500000000');
      expect(result.wallet.transactions).toEqual([
        {
          id: 'tx-1',
          direction: 'deposit',
          amountLamports: '1500000000',
          balanceAfterLamports: '1500000000',
          occurredAt: '2026-12-10T12:00:00.000Z',
        },
      ]);
    }
    expect(before).toEqual(EMPTY_PAPER_WALLET);
  });

  it('withdraw subtracts funds down to a zero balance', () => {
    const result = applyWalletTransaction(
      walletWith('500000000'),
      'withdraw',
      500_000_000n,
      META
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.wallet.balanceLamports).toBe('0');
    }
  });

  it('withdrawal beyond the balance fails and reports the available amount', () => {
    const result = applyWalletTransaction(
      walletWith('1000000000'),
      'withdraw',
      1_000_000_001n,
      META
    );
    expect(result).toEqual({
      ok: false,
      error: 'Insufficient paper balance. Available 1 SOL.',
    });
  });

  it('rejects non-positive amounts', () => {
    expect(applyWalletTransaction(walletWith('0'), 'deposit', 0n, META).ok).toBe(false);
  });

  it('keeps only the newest transactions', () => {
    let wallet = walletWith('0');
    for (let i = 0; i < 55; i += 1) {
      const result = applyWalletTransaction(wallet, 'deposit', 1n, {
        id: `tx-${i}`,
        occurredAt: META.occurredAt,
      });
      if (!result.ok) {
        throw new Error('deposit should succeed');
      }
      wallet = result.wallet;
    }
    expect(wallet.transactions).toHaveLength(50);
    expect(wallet.transactions[0]?.id).toBe('tx-54');
    expect(wallet.balanceLamports).toBe('55');
  });
});

describe('paper wallet storage', () => {
  function fakeStore(initial: string | null): { store: PaperWalletStore; data: Map<string, string> } {
    const data = new Map<string, string>();
    if (initial !== null) {
      data.set('paperWallet', initial);
    }
    return {
      data,
      store: {
        getItem: (key) => data.get(key) ?? null,
        setItem: (key, value) => {
          data.set(key, value);
        },
      },
    };
  }

  const sample = walletWith('1500000000', [
    {
      id: 'tx-1',
      direction: 'deposit',
      amountLamports: '1500000000',
      balanceAfterLamports: '1500000000',
      occurredAt: '2026-12-10T12:00:00.000Z',
    },
  ]);

  it('round-trips a wallet through storage and starts empty when nothing is stored', async () => {
    const { store, data } = fakeStore(null);
    expect(await readPaperWallet(store)).toEqual({ wallet: EMPTY_PAPER_WALLET, failed: false });

    expect(await savePaperWallet(store, sample)).toBe(true);
    expect(data.get('paperWallet')).toContain('1500000000');
    expect(await readPaperWallet(store)).toEqual({ wallet: sample, failed: false });
  });

  it('falls back to an empty wallet (failed) for corrupt stored data', () => {
    expect(parseStoredPaperWallet('not json')).toEqual({
      wallet: EMPTY_PAPER_WALLET,
      failed: true,
    });
    expect(parseStoredPaperWallet('{"balanceLamports":"-5","transactions":[]}')).toEqual({
      wallet: EMPTY_PAPER_WALLET,
      failed: true,
    });
    expect(parseStoredPaperWallet('{"balanceLamports":"5","transactions":[{"id":"x"}]}')).toEqual({
      wallet: EMPTY_PAPER_WALLET,
      failed: true,
    });
    expect(parseStoredPaperWallet(null)).toEqual({ wallet: EMPTY_PAPER_WALLET, failed: false });
    expect(parseStoredPaperWallet('')).toEqual({ wallet: EMPTY_PAPER_WALLET, failed: false });
  });

  it('reports save failures instead of throwing', async () => {
    const failing: PaperWalletStore = {
      getItem: () => {
        throw new Error('storage unavailable');
      },
      setItem: () => {
        throw new Error('storage unavailable');
      },
    };
    expect(await savePaperWallet(failing, sample)).toBe(false);
    expect(await readPaperWallet(failing)).toEqual({
      wallet: EMPTY_PAPER_WALLET,
      failed: true,
    });
  });
});
