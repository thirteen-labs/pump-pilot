import { createHash } from 'node:crypto';

/**
 * Pure server paper-ledger derivation (spec 0018, building on spec
 * 0006 Option 2). Cash and positions derive from immutable ledger
 * entries with exactly the device FIFO rules in
 * `src/features/portfolio/paper-ledger.ts`: buy basis = gross + fee,
 * sell proceeds = gross - fee, partial-lot basis floored with the
 * remainder staying in the lot. Money is BigInt internally, decimal
 * strings at the edges — never float math.
 */

/** Sentinel `normalizedMint` for SOL cash entries in the ledger. */
export const SOL_MINT = 'SOL';
export const SOL_DECIMALS = 9;

export type LedgerEntryLike = {
  sourceKind: string;
  sourceKey: string;
  entryIndex: number;
  activityType: string;
  normalizedMint: string;
  /** Original mint before normalization; absent on paper rows. */
  sourceMint?: string | null;
  tokenDecimals: number;
  /** Signed exact integer string (negative = outflow). */
  quantityDeltaAtomic: string;
  valueSolLamports: string | null;
  swapFeeLamports: string | null;
  occurredAt: Date | string;
};

export type DerivedPosition = {
  mint: string;
  tokenDecimals: number;
  quantityAtomic: string;
  costBasisLamports: string;
  realizedPnlLamports: string;
};

export type DerivedPaperAccount = {
  cashLamports: string;
  positions: DerivedPosition[];
};

/** SHA-256 of the canonical fill values, mirroring the device fingerprint fields. */
export function paperFillFingerprint(fill: {
  mint: string;
  side: string;
  tokenQuantityAtomic: string;
  tokenDecimals: number;
  grossSolLamports: string;
  swapFeeLamports: string;
  occurredAt: string;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        fill.mint,
        fill.side,
        fill.tokenQuantityAtomic,
        fill.tokenDecimals,
        fill.grossSolLamports,
        fill.swapFeeLamports,
        fill.occurredAt,
      ]),
    )
    .digest('hex');
}

/** SHA-256 of the canonical cash-movement values. */
export function paperCashFingerprint(movement: {
  direction: string;
  amountLamports: string;
}): string {
  return createHash('sha256')
    .update(JSON.stringify([movement.direction, movement.amountLamports]))
    .digest('hex');
}

function occurredMs(entry: LedgerEntryLike): number {
  const ms = entry.occurredAt instanceof Date ? entry.occurredAt.getTime() : Date.parse(entry.occurredAt);
  return Number.isFinite(ms) ? ms : 0;
}

type Lot = {
  mint: string;
  tokenDecimals: number;
  quantityAtomic: bigint;
  basisLamports: bigint;
};

/**
 * Derives cash balance and FIFO positions from ledger entries in any
 * input order. Token trades read entry index 0 (the token movement,
 * carrying gross value and swap fee); the SOL leg (index 1) and cash
 * movements feed the cash sum. Unknown activity types are ignored for
 * positions so a future entry kind cannot silently distort basis.
 */
export function derivePaperAccount(entries: readonly LedgerEntryLike[]): DerivedPaperAccount {
  const ordered = [...entries].sort((a, b) => {
    const byTime = occurredMs(a) - occurredMs(b);
    if (byTime !== 0) return byTime;
    if (a.sourceKey !== b.sourceKey) return a.sourceKey < b.sourceKey ? -1 : 1;
    return a.entryIndex - b.entryIndex;
  });

  let cash = 0n;
  const lotsByMint = new Map<string, Lot[]>();
  const realizedByMint = new Map<string, bigint>();
  const metaByMint = new Map<string, Lot>();

  for (const entry of ordered) {
    if (entry.normalizedMint === SOL_MINT) {
      cash += BigInt(entry.quantityDeltaAtomic);
    }

    const isTokenLeg =
      entry.sourceKind === 'paper_fill' &&
      entry.entryIndex === 0 &&
      (entry.activityType === 'buy' || entry.activityType === 'sell');
    if (!isTokenLeg) continue;

    const quantity = BigInt(entry.quantityDeltaAtomic);
    const absoluteQuantity = quantity < 0n ? -quantity : quantity;
    const gross = BigInt(entry.valueSolLamports ?? '0');
    const fee = BigInt(entry.swapFeeLamports ?? '0');

    if (entry.activityType === 'buy') {
      const lot: Lot = {
        mint: entry.normalizedMint,
        tokenDecimals: entry.tokenDecimals,
        quantityAtomic: absoluteQuantity,
        basisLamports: gross + fee,
      };
      const lots = lotsByMint.get(entry.normalizedMint) ?? [];
      lots.push(lot);
      lotsByMint.set(entry.normalizedMint, lots);
      metaByMint.set(entry.normalizedMint, lot);
      continue;
    }

    // Sell: consume FIFO lots, realize P&L against their basis.
    const proceeds = gross - fee;
    let remainingToSell = absoluteQuantity;
    let consumedBasis = 0n;
    const lots = lotsByMint.get(entry.normalizedMint) ?? [];
    while (remainingToSell > 0n && lots.length > 0) {
      const lot = lots[0]!;
      const take = remainingToSell < lot.quantityAtomic ? remainingToSell : lot.quantityAtomic;
      const basisTaken =
        take === lot.quantityAtomic
          ? lot.basisLamports
          : (lot.basisLamports * take) / lot.quantityAtomic;
      consumedBasis += basisTaken;
      lot.quantityAtomic -= take;
      lot.basisLamports -= basisTaken;
      remainingToSell -= take;
      if (lot.quantityAtomic === 0n) lots.shift();
    }
    realizedByMint.set(
      entry.normalizedMint,
      (realizedByMint.get(entry.normalizedMint) ?? 0n) + (proceeds - consumedBasis),
    );
  }

  const positions: DerivedPosition[] = [];
  for (const [mint, lots] of lotsByMint) {
    const quantity = lots.reduce((sum, lot) => sum + lot.quantityAtomic, 0n);
    const basis = lots.reduce((sum, lot) => sum + lot.basisLamports, 0n);
    const meta = metaByMint.get(mint);
    positions.push({
      mint,
      tokenDecimals: meta?.tokenDecimals ?? 0,
      quantityAtomic: quantity.toString(),
      costBasisLamports: basis.toString(),
      realizedPnlLamports: (realizedByMint.get(mint) ?? 0n).toString(),
    });
  }

  return {
    cashLamports: cash.toString(),
    positions: positions
      .filter((p) => p.quantityAtomic !== '0' || p.realizedPnlLamports !== '0')
      .sort((a, b) => a.mint.localeCompare(b.mint)),
  };
}

/** Held atomic quantity for one mint (0 when no position). */
export function heldQuantityAtomic(derived: DerivedPaperAccount, mint: string): bigint {
  const position = derived.positions.find((p) => p.mint === mint);
  return position ? BigInt(position.quantityAtomic) : 0n;
}
