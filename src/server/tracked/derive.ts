import type { BasisStatus } from '../../features/tracked-wallet/contracts';
import { SOL_MINT } from '../paper/ledger';

export { SOL_MINT };
export type { BasisStatus };

/**
 * Pure watched wallet metrics derivation (spec 0020 AC-4/AC-5/AC-6).
 * Portion events come from FIFO lot matching over saved trades: one
 * sale portion matched to one bought lot. Unknown basis stays unknown
 * (null realised profit, never zero filled). Unrealised profit and
 * recent streaks are never computed here, so they cannot influence
 * eligibility or ordering.
 */

export const ELIGIBLE_MIN_CLOSED_TRADES = 20;
export const ELIGIBLE_MIN_SPAN_MS = 30 * 24 * 60 * 60 * 1000;

export type TrackedTradeLike = {
  signature: string;
  entryIndex: number;
  activityType: string;
  normalizedMint: string;
  sourceMint?: string | null;
  tokenDecimals: number;
  quantityDeltaAtomic: string;
  valueSolLamports: string | null;
  swapFeeLamports: string | null;
  occurredAt: Date | string;
};

export type TrackedEntryBasis = {
  signature: string;
  entryIndex: number;
  basisStatus: BasisStatus | 'not_applicable';
};

export type TrackedPortion = {
  signature: string;
  entryIndex: number;
  normalizedMint: string;
  realizedLamports: bigint | null;
  basisKnown: boolean;
  holdSeconds: number | null;
  soldAt: Date;
};

export type DerivedTrackedMetrics = {
  closedTradeCount: number;
  totalTradeCount: number;
  winCount: number;
  lossCount: number;
  realizedKnownLamports: bigint | null;
  basisStatus: BasisStatus;
  averageHoldSeconds: number | null;
  firstTradeAt: Date | null;
  lastTradeAt: Date | null;
  lastActiveAt: Date | null;
  eligible: boolean;
  historyIncomplete: boolean;
  portions: TrackedPortion[];
  perEntryBasis: TrackedEntryBasis[];
};

type Lot = { quantityAtomic: bigint; basisLamports: bigint | null; acquiredAtMs: number };

function occurredMs(entry: TrackedTradeLike): number {
  const ms = entry.occurredAt instanceof Date ? entry.occurredAt.getTime() : Date.parse(entry.occurredAt);
  return Number.isFinite(ms) ? ms : 0;
}

const TOTAL_COUNT_ACTIVITIES = new Set(['buy', 'sell', 'transfer_in', 'transfer_out', 'unknown']);

export function deriveTrackedMetrics(
  entries: readonly TrackedTradeLike[],
  options: { syncState: string; historyIncomplete: boolean },
): DerivedTrackedMetrics {
  const ordered = [...entries].sort((a, b) => {
    const byTime = occurredMs(a) - occurredMs(b);
    if (byTime !== 0) return byTime;
    if (a.signature !== b.signature) return a.signature < b.signature ? -1 : 1;
    return a.entryIndex - b.entryIndex;
  });

  // Index-pointer queues keep FIFO consumption linear instead of the
  // quadratic array shift on single-mint-heavy histories.
  type LotQueue = { lots: Lot[]; head: number };
  const queuesByMint = new Map<string, LotQueue>();
  const queueFor = (mint: string): LotQueue => {
    let queue = queuesByMint.get(mint);
    if (!queue) {
      queue = { lots: [], head: 0 };
      queuesByMint.set(mint, queue);
    }
    return queue;
  };

  const portions: TrackedPortion[] = [];
  const perEntryBasis = new Map<string, TrackedEntryBasis>();
  const entryKey = (e: TrackedTradeLike) => `${e.signature}#${e.entryIndex}`;
  let totalTradeCount = 0;
  let firstTradeAt: Date | null = null;
  let lastTradeAt: Date | null = null;
  let lastActiveAt: Date | null = null;

  for (const entry of ordered) {
    const at = new Date(occurredMs(entry));
    if (!lastActiveAt || at.getTime() > lastActiveAt.getTime()) lastActiveAt = at;
    if (entry.activityType === 'buy' || entry.activityType === 'sell') {
      if (!firstTradeAt || at.getTime() < firstTradeAt.getTime()) firstTradeAt = at;
      if (!lastTradeAt || at.getTime() > lastTradeAt.getTime()) lastTradeAt = at;
    }

    const isSolLeg = entry.normalizedMint === SOL_MINT || entry.activityType === 'network_fee';
    if (!isSolLeg && TOTAL_COUNT_ACTIVITIES.has(entry.activityType)) totalTradeCount += 1;

    if (isSolLeg) {
      perEntryBasis.set(entryKey(entry), {
        signature: entry.signature,
        entryIndex: entry.entryIndex,
        basisStatus: 'not_applicable',
      });
      continue;
    }

    const quantity = BigInt(entry.quantityDeltaAtomic);
    const absolute = quantity < 0n ? -quantity : quantity;
    const fee = entry.swapFeeLamports !== null ? BigInt(entry.swapFeeLamports) : null;

    if (absolute === 0n) {
      perEntryBasis.set(entryKey(entry), {
        signature: entry.signature,
        entryIndex: entry.entryIndex,
        basisStatus: 'unknown',
      });
      continue;
    }

    if (quantity > 0n && (entry.activityType === 'buy' || entry.activityType === 'transfer_in' || entry.activityType === 'unknown')) {
      let basis: bigint | null = null;
      if (entry.activityType === 'buy' && entry.valueSolLamports !== null) {
        basis = BigInt(entry.valueSolLamports) + (fee ?? 0n);
      }
      queueFor(entry.normalizedMint).lots.push({
        quantityAtomic: quantity,
        basisLamports: basis,
        acquiredAtMs: occurredMs(entry),
      });
      perEntryBasis.set(entryKey(entry), {
        signature: entry.signature,
        entryIndex: entry.entryIndex,
        basisStatus: entry.activityType === 'buy' && basis !== null ? 'known' : 'unknown',
      });
      continue;
    }

    if (quantity < 0n) {
      const queue = queueFor(entry.normalizedMint);
      type Taken = { take: bigint; basisTaken: bigint | null; acquiredAtMs: number | null };
      const taken: Taken[] = [];
      let remaining = absolute;
      while (remaining > 0n && queue.head < queue.lots.length) {
        const lot = queue.lots[queue.head]!;
        const take = remaining < lot.quantityAtomic ? remaining : lot.quantityAtomic;
        let basisTaken: bigint | null = null;
        if (lot.basisLamports !== null) {
          basisTaken =
            take === lot.quantityAtomic
              ? lot.basisLamports
              : (lot.basisLamports * take) / lot.quantityAtomic;
          lot.basisLamports -= basisTaken;
        }
        const acquiredAtMs = lot.acquiredAtMs;
        lot.quantityAtomic -= take;
        remaining -= take;
        taken.push({ take, basisTaken, acquiredAtMs });
        if (lot.quantityAtomic === 0n) queue.head += 1;
      }
      if (remaining > 0n) taken.push({ take: remaining, basisTaken: null, acquiredAtMs: null });

      if (entry.activityType === 'sell') {
        const gross = entry.valueSolLamports !== null ? BigInt(entry.valueSolLamports) : null;
        const proceeds = gross !== null ? gross - (fee ?? 0n) : null;
        let proceedsRemaining = proceeds;
        let knownCount = 0;
        taken.forEach((portion, index) => {
          const isLast = index === taken.length - 1;
          let share: bigint | null = null;
          if (proceedsRemaining !== null && proceeds !== null) {
            share = isLast ? proceedsRemaining : (proceeds * portion.take) / absolute;
            proceedsRemaining -= share;
          }
          const known = portion.basisTaken !== null && share !== null;
          if (known) knownCount += 1;
          const holdSeconds =
            known && portion.acquiredAtMs !== null
              ? Math.max(0, Math.floor((occurredMs(entry) - portion.acquiredAtMs) / 1000))
              : null;
          portions.push({
            signature: entry.signature,
            entryIndex: entry.entryIndex,
            normalizedMint: entry.normalizedMint,
            realizedLamports: known ? share! - portion.basisTaken! : null,
            basisKnown: known,
            holdSeconds,
            soldAt: at,
          });
        });
        perEntryBasis.set(entryKey(entry), {
          signature: entry.signature,
          entryIndex: entry.entryIndex,
          basisStatus:
            knownCount === taken.length ? 'known' : knownCount > 0 ? 'partial' : 'unknown',
        });
      } else {
        perEntryBasis.set(entryKey(entry), {
          signature: entry.signature,
          entryIndex: entry.entryIndex,
          basisStatus: 'unknown',
        });
      }
      continue;
    }

    // Positive quantity with an outflow only activity (defensive).
    perEntryBasis.set(entryKey(entry), {
      signature: entry.signature,
      entryIndex: entry.entryIndex,
      basisStatus: 'unknown',
    });
  }

  const knownPortions = portions.filter((p) => p.basisKnown);
  const closedTradeCount = knownPortions.length;
  let realizedKnownLamports: bigint | null = null;
  let winCount = 0;
  let lossCount = 0;
  let holdTotalSeconds = 0;
  let holdCount = 0;
  for (const portion of knownPortions) {
    const realized = portion.realizedLamports!;
    realizedKnownLamports = (realizedKnownLamports ?? 0n) + realized;
    if (realized > 0n) winCount += 1;
    else if (realized < 0n) lossCount += 1;
    if (portion.holdSeconds !== null) {
      holdTotalSeconds += portion.holdSeconds;
      holdCount += 1;
    }
  }

  const basisStatus: BasisStatus =
    portions.length === 0
      ? 'unknown'
      : closedTradeCount === portions.length
        ? 'known'
        : closedTradeCount > 0
          ? 'partial'
          : 'unknown';

  const spanMs =
    firstTradeAt && lastTradeAt ? lastTradeAt.getTime() - firstTradeAt.getTime() : 0;
  const eligible =
    closedTradeCount >= ELIGIBLE_MIN_CLOSED_TRADES &&
    spanMs >= ELIGIBLE_MIN_SPAN_MS &&
    options.syncState === 'ready' &&
    !options.historyIncomplete &&
    basisStatus === 'known';

  return {
    closedTradeCount,
    totalTradeCount,
    winCount,
    lossCount,
    realizedKnownLamports,
    basisStatus,
    averageHoldSeconds: holdCount > 0 ? Math.floor(holdTotalSeconds / holdCount) : null,
    firstTradeAt,
    lastTradeAt,
    lastActiveAt,
    eligible,
    historyIncomplete: options.historyIncomplete,
    portions,
    perEntryBasis: [...perEntryBasis.values()],
  };
}
