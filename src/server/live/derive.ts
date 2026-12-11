import { SOL_MINT, type LedgerEntryLike } from '../paper/ledger';

/**
 * Pure Live FIFO derivation (spec 0006): positions, known vs unknown
 * basis, and realized profit/loss from `live_chain` ledger entries.
 * Mirrors the paper engine's exactness rules (partial-lot basis floored
 * with the remainder staying in the lot; BigInt throughout) and adds
 * the spec's unknown-basis handling:
 *
 * - Acquisitions without identifiable SOL consideration (transfers in,
 *   token-for-token swaps) carry unknown basis.
 * - Sales consume FIFO lots; the known-basis portion realizes P&L,
 *   the unknown portion stays unknown — never zero-filled.
 * - Outflows beyond known lots (incomplete RPC history) consume a
 *   deficit reported as unknown-basis quantity, so the displayed
 *   quantity still reconciles with the sum of movements.
 */

export type BasisStatus = 'known' | 'partial' | 'unknown';

export type DerivedLivePosition = {
  normalizedMint: string;
  sourceMint: string | null;
  tokenDecimals: number;
  /** Signed: negative when history is incomplete (deficit). */
  quantityAtomic: bigint;
  /** Basis of known-basis lots still held. */
  knownCostBasisLamports: bigint;
  /** Quantity held (or deficit) whose basis is unknown. */
  unknownBasisQuantityAtomic: bigint;
  costBasisStatus: BasisStatus;
  realizedKnownLamports: bigint;
  realizedStatus: BasisStatus;
};

type Lot = { quantityAtomic: bigint; basisLamports: bigint | null };

function occurredMs(entry: LedgerEntryLike): number {
  const ms = entry.occurredAt instanceof Date ? entry.occurredAt.getTime() : Date.parse(entry.occurredAt);
  return Number.isFinite(ms) ? ms : 0;
}

export function deriveLivePositions(entries: readonly LedgerEntryLike[]): DerivedLivePosition[] {
  const ordered = [...entries]
    .filter((entry) => entry.sourceKind === 'live_chain' && entry.normalizedMint !== SOL_MINT)
    .sort((a, b) => {
      const byTime = occurredMs(a) - occurredMs(b);
      if (byTime !== 0) return byTime;
      if (a.sourceKey !== b.sourceKey) return a.sourceKey < b.sourceKey ? -1 : 1;
      return a.entryIndex - b.entryIndex;
    });

  const lotsByMint = new Map<string, Lot[]>();
  const deficitByMint = new Map<string, bigint>();
  const metaByMint = new Map<string, { tokenDecimals: number; sourceMint: string | null }>();
  const realizedByMint = new Map<string, { known: bigint; hasKnown: boolean; hasUnknown: boolean }>();

  const lotsFor = (mint: string): Lot[] => {
    let lots = lotsByMint.get(mint);
    if (!lots) {
      lots = [];
      lotsByMint.set(mint, lots);
    }
    return lots;
  };

  /** Consumes FIFO lots; returns portions as basis buckets (null = unknown/deficit). */
  function consume(mint: string, quantity: bigint): { take: bigint; basisTaken: bigint | null }[] {
    const portions: { take: bigint; basisTaken: bigint | null }[] = [];
    let remaining = quantity;
    const lots = lotsFor(mint);
    while (remaining > 0n && lots.length > 0) {
      const lot = lots[0]!;
      const take = remaining < lot.quantityAtomic ? remaining : lot.quantityAtomic;
      let basisTaken: bigint | null = null;
      if (lot.basisLamports !== null) {
        basisTaken =
          take === lot.quantityAtomic
            ? lot.basisLamports
            : (lot.basisLamports * take) / lot.quantityAtomic;
        lot.basisLamports -= basisTaken;
      }
      lot.quantityAtomic -= take;
      remaining -= take;
      portions.push({ take, basisTaken });
      if (lot.quantityAtomic === 0n) lots.shift();
    }
    if (remaining > 0n) {
      deficitByMint.set(mint, (deficitByMint.get(mint) ?? 0n) + remaining);
      portions.push({ take: remaining, basisTaken: null });
    }
    return portions;
  }

  for (const entry of ordered) {
    const mint = entry.normalizedMint;
    const meta = metaByMint.get(mint);
    if (!meta) {
      metaByMint.set(mint, {
        tokenDecimals: entry.tokenDecimals,
        sourceMint: entry.sourceMint ?? mint,
      });
    } else if (!meta.sourceMint && entry.sourceMint) {
      meta.sourceMint = entry.sourceMint;
    }

    const quantity = BigInt(entry.quantityDeltaAtomic);
    const absolute = quantity < 0n ? -quantity : quantity;
    if (absolute === 0n) continue;

    if (entry.activityType === 'buy' && quantity > 0n) {
      lotsFor(mint).push({
        quantityAtomic: quantity,
        basisLamports:
          entry.valueSolLamports !== null ? BigInt(entry.valueSolLamports) : null,
      });
      continue;
    }
    if (entry.activityType === 'transfer_in' && quantity > 0n) {
      lotsFor(mint).push({ quantityAtomic: quantity, basisLamports: null });
      continue;
    }
    if (entry.activityType === 'unknown' && quantity > 0n) {
      lotsFor(mint).push({ quantityAtomic: quantity, basisLamports: null });
      continue;
    }

    if (quantity < 0n) {
      const portions = consume(mint, absolute);
      if (entry.activityType === 'sell') {
        const realized = realizedByMint.get(mint) ?? { known: 0n, hasKnown: false, hasUnknown: false };
        const proceeds = entry.valueSolLamports !== null ? BigInt(entry.valueSolLamports) : null;
        let proceedsRemaining = proceeds;
        portions.forEach((portion, index) => {
          const isLast = index === portions.length - 1;
          let share: bigint | null = null;
          if (proceedsRemaining !== null && proceeds !== null) {
            share = isLast
              ? proceedsRemaining
              : (proceeds * portion.take) / absolute;
            proceedsRemaining -= share;
          }
          if (portion.basisTaken !== null && share !== null) {
            realized.known += share - portion.basisTaken;
            realized.hasKnown = true;
          } else {
            realized.hasUnknown = true;
          }
        });
        realizedByMint.set(mint, realized);
      }
      // transfer_out / unknown outflows consume lots without realizing.
    }
  }

  const positions: DerivedLivePosition[] = [];
  for (const mint of metaByMint.keys()) {
    const lots = lotsByMint.get(mint) ?? [];
    const heldQuantity = lots.reduce((sum, lot) => sum + lot.quantityAtomic, 0n);
    const deficit = deficitByMint.get(mint) ?? 0n;
    const quantityAtomic = heldQuantity - deficit;
    const knownCostBasisLamports = lots.reduce(
      (sum, lot) => sum + (lot.basisLamports ?? 0n),
      0n,
    );
    const unknownLotQuantity = lots.reduce(
      (sum, lot) => sum + (lot.basisLamports === null ? lot.quantityAtomic : 0n),
      0n,
    );
    const unknownBasisQuantityAtomic = unknownLotQuantity + deficit;
    const costBasisStatus: BasisStatus =
      unknownBasisQuantityAtomic === 0n
        ? 'known'
        : knownCostBasisLamports > 0n
          ? 'partial'
          : 'unknown';

    const realized = realizedByMint.get(mint);
    const realizedStatus: BasisStatus = !realized || (!realized.hasKnown && !realized.hasUnknown)
      ? 'known'
      : realized.hasKnown && realized.hasUnknown
        ? 'partial'
        : realized.hasKnown
          ? 'known'
          : 'unknown';

    // Positions are holdings. Fully closed lots stay visible in
    // history and realized results, not as zero-quantity rows here.
    if (quantityAtomic === 0n) continue;
    const meta = metaByMint.get(mint)!;
    positions.push({
      normalizedMint: mint,
      sourceMint: meta.sourceMint,
      tokenDecimals: meta.tokenDecimals,
      quantityAtomic,
      knownCostBasisLamports,
      unknownBasisQuantityAtomic,
      costBasisStatus,
      realizedKnownLamports: realized?.known ?? 0n,
      realizedStatus,
    });
  }

  return positions.sort((a, b) =>
    a.normalizedMint < b.normalizedMint ? -1 : a.normalizedMint > b.normalizedMint ? 1 : 0,
  );
}
