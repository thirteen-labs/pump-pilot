import { describe, expect, it } from 'vitest';

import {
  applyPaperFill,
  derivePositions,
  EMPTY_PAPER_LEDGER,
  type PaperFill,
  type PaperLedger,
} from '../../src/features/portfolio/paper-ledger';
import {
  derivePaperAccount,
  heldQuantityAtomic,
  paperCashFingerprint,
  paperFillFingerprint,
  SOL_DECIMALS,
  SOL_MINT,
  type LedgerEntryLike,
} from '../../src/server/paper/ledger';

const MINT = 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump';

function applyOk(ledger: PaperLedger, f: PaperFill): PaperLedger {
  const result = applyPaperFill(ledger, f);
  if (!result.ok) throw new Error(`expected fill to apply: ${result.error}`);
  return result.ledger;
}

/** Mirrors the service's entry construction for one fill (spec 0018). */
function fillEntries(fill: PaperFill): LedgerEntryLike[] {
  const gross = BigInt(fill.grossSolLamports);
  const fee = BigInt(fill.swapFeeLamports);
  const quantity = BigInt(fill.tokenQuantityAtomic);
  return [
    {
      sourceKind: 'paper_fill',
      sourceKey: fill.id,
      entryIndex: 0,
      activityType: fill.side,
      normalizedMint: fill.mint,
      tokenDecimals: fill.tokenDecimals,
      quantityDeltaAtomic: (fill.side === 'buy' ? quantity : -quantity).toString(),
      valueSolLamports: fill.grossSolLamports,
      swapFeeLamports: fill.swapFeeLamports,
      occurredAt: fill.occurredAt,
    },
    {
      sourceKind: 'paper_fill',
      sourceKey: fill.id,
      entryIndex: 1,
      activityType: fill.side,
      normalizedMint: SOL_MINT,
      tokenDecimals: SOL_DECIMALS,
      quantityDeltaAtomic: (
        fill.side === 'buy' ? -(gross + fee) : gross - fee
      ).toString(),
      valueSolLamports: null,
      swapFeeLamports: null,
      occurredAt: fill.occurredAt,
    },
  ];
}

function cashEntry(
  key: string,
  direction: 'deposit' | 'withdraw',
  amountLamports: string,
  occurredAt: string,
): LedgerEntryLike {
  return {
    sourceKind: 'paper_cash',
    sourceKey: key,
    entryIndex: 0,
    activityType: direction === 'deposit' ? 'cash_deposit' : 'cash_withdrawal',
    normalizedMint: SOL_MINT,
    tokenDecimals: SOL_DECIMALS,
    quantityDeltaAtomic:
      direction === 'deposit' ? amountLamports : `-${amountLamports}`,
    valueSolLamports: null,
    swapFeeLamports: null,
    occurredAt,
  };
}

const FILLS: PaperFill[] = [
  {
    id: 'fill-1',
    mint: MINT,
    symbol: 'EXMPL',
    name: 'Example Token',
    side: 'buy',
    tokenQuantityAtomic: '10000',
    tokenDecimals: 2,
    grossSolLamports: '2000000000',
    swapFeeLamports: '10000000',
    occurredAt: '2026-12-11T10:00:00.000Z',
  },
  {
    id: 'fill-2',
    mint: MINT,
    symbol: 'EXMPL',
    name: 'Example Token',
    side: 'buy',
    tokenQuantityAtomic: '5000',
    tokenDecimals: 2,
    grossSolLamports: '1500000000',
    swapFeeLamports: '0',
    occurredAt: '2026-12-11T10:01:00.000Z',
  },
  {
    id: 'fill-3',
    mint: MINT,
    symbol: 'EXMPL',
    name: 'Example Token',
    side: 'sell',
    tokenQuantityAtomic: '12000',
    tokenDecimals: 2,
    grossSolLamports: '4000000000',
    swapFeeLamports: '20000000',
    occurredAt: '2026-12-11T10:02:00.000Z',
  },
];

describe('server paper ledger derivation (spec 0018)', () => {
  it('matches the device FIFO engine on the same fills, fees included', () => {
    let ledger = EMPTY_PAPER_LEDGER;
    for (const f of FILLS) ledger = applyOk(ledger, f);
    const devicePositions = derivePositions(ledger.fills);

    const entries: LedgerEntryLike[] = [
      cashEntry('cash-1', 'deposit', '10000000000', '2026-12-11T09:00:00.000Z'),
      ...FILLS.flatMap(fillEntries),
    ];
    const derived = derivePaperAccount(entries);

    // Cash: 10 SOL in, buys 2.01 + 1.5 SOL out, sell proceeds 3.98 SOL in.
    expect(derived.cashLamports).toBe('10470000000');
    expect(derived.positions).toHaveLength(devicePositions.length);
    for (const [index, device] of devicePositions.entries()) {
      expect(derived.positions[index]).toMatchObject({
        mint: device.mint,
        tokenDecimals: device.tokenDecimals,
        quantityAtomic: device.quantityAtomic,
        costBasisLamports: device.costBasisLamports,
        realizedPnlLamports: device.realizedPnlLamports,
      });
    }
    expect(heldQuantityAtomic(derived, MINT)).toBe(BigInt(devicePositions[0]!.quantityAtomic));
  });

  it('is order-independent: shuffled entries derive the same account', () => {
    const entries: LedgerEntryLike[] = [
      cashEntry('cash-1', 'deposit', '10000000000', '2026-12-11T09:00:00.000Z'),
      ...FILLS.flatMap(fillEntries),
    ];
    const shuffled = [...entries].reverse();
    expect(derivePaperAccount(shuffled)).toEqual(derivePaperAccount(entries));
  });

  it('derives an empty account from no entries', () => {
    expect(derivePaperAccount([])).toEqual({ cashLamports: '0', positions: [] });
  });

  it('nets deposits and withdrawals into the cash balance only', () => {
    const derived = derivePaperAccount([
      cashEntry('cash-1', 'deposit', '3000000000', '2026-12-11T09:00:00.000Z'),
      cashEntry('cash-2', 'withdraw', '1250000000', '2026-12-11T09:05:00.000Z'),
    ]);
    expect(derived).toEqual({ cashLamports: '1750000000', positions: [] });
  });

  it('keeps fingerprinted identity stable for retries and sensitive to changes', () => {
    const fill = FILLS[0]!;
    const base = {
      mint: fill.mint,
      side: fill.side,
      tokenQuantityAtomic: fill.tokenQuantityAtomic,
      tokenDecimals: fill.tokenDecimals,
      grossSolLamports: fill.grossSolLamports,
      swapFeeLamports: fill.swapFeeLamports,
      occurredAt: fill.occurredAt,
    };
    expect(paperFillFingerprint(base)).toBe(paperFillFingerprint({ ...base }));
    expect(paperFillFingerprint({ ...base, grossSolLamports: '1' })).not.toBe(
      paperFillFingerprint(base),
    );

    const cash = { direction: 'deposit', amountLamports: '100' };
    expect(paperCashFingerprint(cash)).toBe(paperCashFingerprint({ ...cash }));
    expect(paperCashFingerprint({ ...cash, direction: 'withdraw' })).not.toBe(
      paperCashFingerprint(cash),
    );
  });
});
