import { describe, expect, it } from 'vitest';

import {
  EMPTY_PAPER_LEDGER,
  applyPaperFill,
  derivePositions,
  formatAtomicAmount,
  parseStoredPaperLedger,
  parseTokenAmount,
  readPaperLedger,
  savePaperLedger,
  type PaperFill,
  type PaperLedger,
  type PaperLedgerStore,
} from '../../src/features/portfolio/paper-ledger';

const MINT = 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump';
const AT = '2026-12-10T12:00:00.000Z';

function fill(overrides: Partial<PaperFill> = {}): PaperFill {
  return {
    id: 'fill-1',
    mint: MINT,
    symbol: 'EXMPL',
    name: 'Example Token',
    side: 'buy',
    tokenQuantityAtomic: '10000', // 100.00 at 2 decimals
    tokenDecimals: 2,
    grossSolLamports: '2000000000', // 2 SOL
    swapFeeLamports: '10000000', // 0.01 SOL
    occurredAt: AT,
    ...overrides,
  };
}

function applyOk(ledger: PaperLedger, f: PaperFill): PaperLedger {
  const result = applyPaperFill(ledger, f);
  if (!result.ok) throw new Error(`expected fill to apply: ${result.error}`);
  return result.ledger;
}

describe('paper ledger FIFO accounting', () => {
  it('buy creates a position with basis of gross plus swap fee', () => {
    const ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    const [position] = derivePositions(ledger.fills);
    expect(position).toMatchObject({
      mint: MINT,
      quantityAtomic: '10000',
      costBasisLamports: '2010000000',
      realizedPnlLamports: '0',
    });
  });

  it('partial sell realizes P&L on consumed basis and keeps the remainder', () => {
    let ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    ledger = applyOk(
      ledger,
      fill({
        id: 'fill-2',
        side: 'sell',
        tokenQuantityAtomic: '4000',
        grossSolLamports: '1000000000',
        swapFeeLamports: '5000000',
        occurredAt: '2026-12-10T13:00:00.000Z',
      }),
    );
    const [position] = derivePositions(ledger.fills);
    // Proceeds 0.995 SOL, consumed basis 0.804 SOL -> +0.191 SOL realized.
    expect(position?.quantityAtomic).toBe('6000');
    expect(position?.costBasisLamports).toBe('1206000000');
    expect(position?.realizedPnlLamports).toBe('191000000');
  });

  it('closing a position keeps its realized P&L visible', () => {
    let ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    ledger = applyOk(
      ledger,
      fill({
        id: 'fill-2',
        side: 'sell',
        tokenQuantityAtomic: '10000',
        grossSolLamports: '3000000000',
        swapFeeLamports: '0',
      }),
    );
    const [position] = derivePositions(ledger.fills);
    expect(position?.quantityAtomic).toBe('0');
    expect(position?.realizedPnlLamports).toBe('990000000');
  });

  it('rejects a sell larger than the held position', () => {
    const ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    const result = applyPaperFill(
      ledger,
      fill({ id: 'fill-2', side: 'sell', tokenQuantityAtomic: '10001' }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Insufficient paper position');
    expect(derivePositions(ledger.fills)[0]?.quantityAtomic).toBe('10000');
  });

  it('rejects a sell fee larger than gross proceeds and invalid shapes', () => {
    const ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    expect(
      applyPaperFill(
        ledger,
        fill({ id: 's1', side: 'sell', tokenQuantityAtomic: '1', grossSolLamports: '5', swapFeeLamports: '6' }),
      ).ok,
    ).toBe(false);
    expect(applyPaperFill(ledger, fill({ id: 'x', tokenQuantityAtomic: '0' })).ok).toBe(false);
    expect(applyPaperFill(ledger, fill({ id: 'x', tokenQuantityAtomic: '-5' })).ok).toBe(false);
  });
});

describe('paper ledger idempotency', () => {
  it('re-applying the identical fill is a no-op', () => {
    const ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    const again = applyPaperFill(ledger, fill());
    expect(again).toEqual({ ok: true, ledger, duplicate: true });
    expect(derivePositions(ledger.fills)[0]?.quantityAtomic).toBe('10000');
  });

  it('reusing a fill id with different values is a conflict', () => {
    const ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    const conflict = applyPaperFill(ledger, fill({ grossSolLamports: '1' }));
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.error).toContain('different values');
  });
});

describe('token amount parsing and formatting', () => {
  it('parses exact decimals without float math', () => {
    expect(parseTokenAmount('1.5', 2)).toEqual({ ok: true, atomic: 150n });
    expect(parseTokenAmount('.25', 2)).toEqual({ ok: true, atomic: 25n });
    expect(parseTokenAmount('100', 2)).toEqual({ ok: true, atomic: 10000n });
    expect(parseTokenAmount('1.005', 2)).toEqual({
      ok: false,
      error: 'Use at most 2 decimal places.',
    });
    expect(parseTokenAmount('-1', 2).ok).toBe(false);
    expect(parseTokenAmount('0', 2).ok).toBe(false);
    expect(parseTokenAmount('', 2).ok).toBe(false);
  });

  it('formats atomic amounts with trailing zeros trimmed', () => {
    expect(formatAtomicAmount(10000n, 2)).toBe('100');
    expect(formatAtomicAmount(6000n, 2)).toBe('60');
    expect(formatAtomicAmount(150n, 2)).toBe('1.5');
    expect(formatAtomicAmount('1', 9)).toBe('0.000000001');
    expect(formatAtomicAmount(-500n, 2)).toBe('-5');
  });
});

describe('paper ledger storage', () => {
  function fakeStore(initial: string | null): { store: PaperLedgerStore; data: Map<string, string> } {
    const data = new Map<string, string>();
    if (initial !== null) data.set('paperLedger', initial);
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

  it('round-trips a ledger and starts empty when nothing is stored', async () => {
    const { store } = fakeStore(null);
    expect(await readPaperLedger(store)).toEqual({ ledger: EMPTY_PAPER_LEDGER, failed: false });
    const ledger = applyOk(EMPTY_PAPER_LEDGER, fill());
    expect(await savePaperLedger(store, ledger)).toBe(true);
    expect(await readPaperLedger(store)).toEqual({ ledger, failed: false });
  });

  it('falls back to an empty ledger for corrupt stored data', () => {
    expect(parseStoredPaperLedger('not json')).toEqual({
      ledger: EMPTY_PAPER_LEDGER,
      failed: true,
    });
    expect(parseStoredPaperLedger('{"fills":[{"id":"x"}]}')).toEqual({
      ledger: EMPTY_PAPER_LEDGER,
      failed: true,
    });
    expect(parseStoredPaperLedger(null)).toEqual({
      ledger: EMPTY_PAPER_LEDGER,
      failed: false,
    });
  });

  it('reports save failures instead of throwing', async () => {
    const failing: PaperLedgerStore = {
      getItem: () => {
        throw new Error('storage unavailable');
      },
      setItem: () => {
        throw new Error('storage unavailable');
      },
    };
    expect(await savePaperLedger(failing, EMPTY_PAPER_LEDGER)).toBe(false);
  });
});
