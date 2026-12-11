import type {
  DashboardActivityPreview,
  DashboardPositionPreview,
} from '../../features/home/contracts';
import { formatLamportsToSol } from '../../features/portfolio/wallet';

/**
 * Pure dashboard projection helpers (spec 0008): exact SOL decimal
 * conversion and the spec's stable section orderings. No database or
 * RPC imports, so every ordering rule is unit-testable directly.
 */

/** Lamports to the wire SOL decimal string (`^-?[0-9]+(\.[0-9]{1,9})?$`). */
export function lamportsToSolDecimal(lamports: bigint): string {
  return formatLamportsToSol(lamports);
}

/** Inverse of `lamportsToSolDecimal` for ordering; input is server-produced. */
export function solDecimalToLamports(value: string): bigint {
  const negative = value.startsWith('-');
  const bare = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = bare.split('.');
  const scaled = BigInt(whole) * 1_000_000_000n + BigInt((fraction + '000000000').slice(0, 9) || '0');
  return negative ? -scaled : scaled;
}

/**
 * Position order (spec 0008 AC-4): known exposure descending, unavailable
 * exposure last, then normalized mint ascending.
 */
export function sortPositionPreviews(
  items: DashboardPositionPreview[],
): DashboardPositionPreview[] {
  return [...items].sort((a, b) => {
    if (a.exposureSol === null && b.exposureSol === null) {
      return a.normalizedMint < b.normalizedMint ? -1 : a.normalizedMint > b.normalizedMint ? 1 : 0;
    }
    if (a.exposureSol === null) return 1;
    if (b.exposureSol === null) return -1;
    const byExposure = solDecimalToLamports(b.exposureSol) - solDecimalToLamports(a.exposureSol);
    if (byExposure !== 0n) return byExposure > 0n ? 1 : -1;
    return a.normalizedMint < b.normalizedMint ? -1 : a.normalizedMint > b.normalizedMint ? 1 : 0;
  });
}

/**
 * Activity order (spec 0008 AC-5): event time descending, then event
 * type ascending, then stable event id ascending.
 */
export function sortActivityPreviews(
  items: DashboardActivityPreview[],
): DashboardActivityPreview[] {
  return [...items].sort((a, b) => {
    const byTime = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
    if (byTime !== 0) return byTime;
    if (a.eventType !== b.eventType) return a.eventType < b.eventType ? -1 : 1;
    if (a.eventId !== b.eventId) return a.eventId < b.eventId ? -1 : 1;
    return 0;
  });
}

/**
 * Total exposure/unrealized only when every position is valued: a partial
 * sum would silently understate exposure. An empty position list is a
 * validated zero, not a missing value.
 */
export function sumLamportsOrNull(values: (bigint | null)[]): bigint | null {
  if (values.some((value) => value === null)) return null;
  return values.reduce<bigint>((total, value) => total + (value ?? 0n), 0n);
}

/**
 * Realized P&L total over every ledger position, including closed
 * zero-quantity positions that retain realized profit or loss.
 * Summing held positions only would fabricate a zero after a user
 * sells everything.
 */
export function sumRealizedPnlLamports(
  positions: readonly { realizedPnlLamports: string }[],
): bigint {
  return positions.reduce<bigint>((total, position) => total + BigInt(position.realizedPnlLamports), 0n);
}
