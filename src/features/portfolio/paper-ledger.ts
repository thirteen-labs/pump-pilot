/**
 * On-device paper trading ledger (features #14/#15 device-local slice).
 *
 * Money and token quantities are exact integers (BigInt internally,
 * decimal strings in stored data) — never float math. Fills are applied
 * FIFO: a buy's cost basis is gross SOL + swap fee; a sell's proceeds are
 * gross SOL − swap fee. Re-applying a fill with the same id and identical
 * values is a no-op; the same id with different values is a conflict.
 *
 * There is no server account or price source yet, so executions are only
 * recorded when a caller supplies a confirmed fill (see spec 0012: the
 * screen shows an explicit unavailable-quote state until pricing exists).
 * This module never invents a price.
 */

export const PAPER_LEDGER_STORAGE_KEY = 'paperLedger';
export const MAX_PAPER_FILLS = 200;

export type PaperFillSide = 'buy' | 'sell';

export type PaperFill = {
  /** Stable fill identifier; retries with this id are idempotent. */
  id: string;
  mint: string;
  /** Display snapshot captured at trade time. */
  symbol: string;
  name: string;
  side: PaperFillSide;
  /** Exact token quantity in atomic units (decimals supplied separately). */
  tokenQuantityAtomic: string;
  tokenDecimals: number;
  /** Gross SOL consideration in lamports, excluding the swap fee. */
  grossSolLamports: string;
  swapFeeLamports: string;
  occurredAt: string;
};

export type PaperLedger = {
  fills: PaperFill[];
};

export const EMPTY_PAPER_LEDGER: PaperLedger = { fills: [] };

export type PaperPosition = {
  mint: string;
  symbol: string;
  name: string;
  tokenDecimals: number;
  quantityAtomic: string;
  /** Remaining FIFO cost basis in lamports. */
  costBasisLamports: string;
  /** Realized P&L in lamports (negative when at a loss). */
  realizedPnlLamports: string;
};

export type ApplyFillResult =
  | { ok: true; ledger: PaperLedger; duplicate: boolean }
  | { ok: false; error: string };

const ATOMIC_PATTERN = /^\d+$/;

export function fillFingerprint(fill: PaperFill): string {
  return JSON.stringify([
    fill.mint,
    fill.side,
    fill.tokenQuantityAtomic,
    fill.tokenDecimals,
    fill.grossSolLamports,
    fill.swapFeeLamports,
    fill.occurredAt,
  ]);
}

function isValidFillShape(fill: PaperFill): string | null {
  if (!fill.id || fill.id.length === 0) return 'Fill is missing its identifier.';
  if (!fill.mint) return 'Fill is missing the token mint.';
  if (!ATOMIC_PATTERN.test(fill.tokenQuantityAtomic) || BigInt(fill.tokenQuantityAtomic) <= 0n) {
    return 'Fill quantity must be greater than zero.';
  }
  if (!Number.isInteger(fill.tokenDecimals) || fill.tokenDecimals < 0 || fill.tokenDecimals > 18) {
    return 'Fill token decimals are invalid.';
  }
  if (!ATOMIC_PATTERN.test(fill.grossSolLamports)) return 'Fill gross SOL value is invalid.';
  if (!ATOMIC_PATTERN.test(fill.swapFeeLamports)) return 'Fill swap fee is invalid.';
  if (fill.side === 'sell' && BigInt(fill.swapFeeLamports) > BigInt(fill.grossSolLamports)) {
    return 'Sell swap fee cannot exceed the gross SOL received.';
  }
  return null;
}

/**
 * Apply a fill to the ledger. Pure: returns a new ledger on success and
 * never mutates the input. A sell larger than the held position fails.
 */
export function applyPaperFill(ledger: PaperLedger, fill: PaperFill): ApplyFillResult {
  const shapeError = isValidFillShape(fill);
  if (shapeError) return { ok: false, error: shapeError };

  const existing = ledger.fills.find((candidate) => candidate.id === fill.id);
  if (existing) {
    if (fillFingerprint(existing) === fillFingerprint(fill)) {
      return { ok: true, ledger, duplicate: true };
    }
    return {
      ok: false,
      error: 'This fill identifier was already used with different values.',
    };
  }

  if (fill.side === 'sell') {
    const held = derivePositions(ledger.fills).find((p) => p.mint === fill.mint);
    const heldQuantity = held ? BigInt(held.quantityAtomic) : 0n;
    if (BigInt(fill.tokenQuantityAtomic) > heldQuantity) {
      const available =
        heldQuantity > 0n
          ? formatAtomicAmount(heldQuantity, fill.tokenDecimals)
          : '0';
      return {
        ok: false,
        error: `Insufficient paper position. Available ${available} ${fill.symbol || 'tokens'}.`,
      };
    }
  }

  return {
    ok: true,
    ledger: { fills: [fill, ...ledger.fills].slice(0, MAX_PAPER_FILLS) },
    duplicate: false,
  };
}

type Lot = {
  mint: string;
  symbol: string;
  name: string;
  tokenDecimals: number;
  quantityAtomic: bigint;
  basisLamports: bigint;
};

/** Derive FIFO positions, remaining cost basis, and realized P&L per mint. */
export function derivePositions(fills: readonly PaperFill[]): PaperPosition[] {
  const ordered = [...fills].reverse(); // stored newest-first; replay oldest-first
  const lotsByMint = new Map<string, Lot[]>();
  const realizedByMint = new Map<string, bigint>();
  const metaByMint = new Map<string, Lot>();

  for (const fill of ordered) {
    const quantity = BigInt(fill.tokenQuantityAtomic);
    const gross = BigInt(fill.grossSolLamports);
    const fee = BigInt(fill.swapFeeLamports);

    if (fill.side === 'buy') {
      const lot: Lot = {
        mint: fill.mint,
        symbol: fill.symbol,
        name: fill.name,
        tokenDecimals: fill.tokenDecimals,
        quantityAtomic: quantity,
        basisLamports: gross + fee,
      };
      const lots = lotsByMint.get(fill.mint) ?? [];
      lots.push(lot);
      lotsByMint.set(fill.mint, lots);
      metaByMint.set(fill.mint, lot);
      continue;
    }

    // Sell: consume FIFO lots, realize P&L against their basis.
    const proceeds = gross - fee;
    let remainingToSell = quantity;
    let consumedBasis = 0n;
    const lots = lotsByMint.get(fill.mint) ?? [];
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
      fill.mint,
      (realizedByMint.get(fill.mint) ?? 0n) + (proceeds - consumedBasis),
    );
  }

  const positions: PaperPosition[] = [];
  for (const [mint, lots] of lotsByMint) {
    const quantity = lots.reduce((sum, lot) => sum + lot.quantityAtomic, 0n);
    const basis = lots.reduce((sum, lot) => sum + lot.basisLamports, 0n);
    const meta = metaByMint.get(mint);
    positions.push({
      mint,
      symbol: meta?.symbol ?? '',
      name: meta?.name ?? '',
      tokenDecimals: meta?.tokenDecimals ?? 0,
      quantityAtomic: quantity.toString(),
      costBasisLamports: basis.toString(),
      realizedPnlLamports: (realizedByMint.get(mint) ?? 0n).toString(),
    });
  }

  return positions
    .filter((p) => p.quantityAtomic !== '0' || p.realizedPnlLamports !== '0')
    .sort((a, b) => a.mint.localeCompare(b.mint));
}

/** Held atomic quantity for one mint (0 when no position). */
export function heldQuantityAtomic(
  ledger: PaperLedger,
  mint: string,
): bigint {
  const position = derivePositions(ledger.fills).find((p) => p.mint === mint);
  return position ? BigInt(position.quantityAtomic) : 0n;
}

// --- Exact decimal <-> atomic conversion (token decimals parameterized) ---

export type TokenParseResult =
  | { ok: true; atomic: bigint }
  | { ok: false; error: string };

export function parseTokenAmount(input: string, decimals: number): TokenParseResult {
  const value = input.trim();
  if (value.length === 0) return { ok: false, error: 'Enter an amount.' };
  if (value.startsWith('-')) return { ok: false, error: 'Amount cannot be negative.' };
  if (!/^\d*(\.\d*)?$/.test(value) || value === '.') {
    return { ok: false, error: 'Enter a valid amount, for example 1.5.' };
  }
  const [wholePart, fractionPart = ''] = value.split('.');
  if (fractionPart.length > decimals) {
    return { ok: false, error: `Use at most ${decimals} decimal places.` };
  }
  const scale = 10n ** BigInt(decimals);
  const whole = wholePart.length > 0 ? BigInt(wholePart) : 0n;
  const fraction = BigInt(fractionPart.padEnd(decimals, '0') || '0');
  const atomic = whole * scale + fraction;
  if (atomic <= 0n) return { ok: false, error: 'Amount must be greater than 0.' };
  return { ok: true, atomic };
}

export function formatAtomicAmount(atomic: bigint | string, decimals: number): string {
  const value = typeof atomic === 'bigint' ? atomic : BigInt(atomic);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = absolute / scale;
  const fraction = (absolute % scale)
    .toString()
    .padStart(decimals, '0')
    .replace(/0+$/, '');
  const sign = negative ? '-' : '';
  return fraction.length > 0 && decimals > 0 ? `${sign}${whole}.${fraction}` : `${sign}${whole}`;
}

// --- Storage (mirrors the paper wallet storage pattern) ---

export type PaperLedgerStore = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
};

function isPaperFill(value: unknown): value is PaperFill {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.mint === 'string' &&
    candidate.mint.length > 0 &&
    (candidate.side === 'buy' || candidate.side === 'sell') &&
    typeof candidate.tokenQuantityAtomic === 'string' &&
    ATOMIC_PATTERN.test(candidate.tokenQuantityAtomic) &&
    typeof candidate.tokenDecimals === 'number' &&
    Number.isInteger(candidate.tokenDecimals) &&
    typeof candidate.grossSolLamports === 'string' &&
    ATOMIC_PATTERN.test(candidate.grossSolLamports) &&
    typeof candidate.swapFeeLamports === 'string' &&
    ATOMIC_PATTERN.test(candidate.swapFeeLamports) &&
    typeof candidate.occurredAt === 'string' &&
    candidate.occurredAt.length > 0
  );
}

export function parseStoredPaperLedger(raw: string | null): {
  ledger: PaperLedger;
  failed: boolean;
} {
  if (raw === null || raw === '') return { ledger: EMPTY_PAPER_LEDGER, failed: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ledger: EMPTY_PAPER_LEDGER, failed: true };
    }
    const candidate = parsed as Record<string, unknown>;
    if (!Array.isArray(candidate.fills) || !candidate.fills.every(isPaperFill)) {
      return { ledger: EMPTY_PAPER_LEDGER, failed: true };
    }
    return {
      ledger: { fills: candidate.fills.slice(0, MAX_PAPER_FILLS) },
      failed: false,
    };
  } catch {
    return { ledger: EMPTY_PAPER_LEDGER, failed: true };
  }
}

export async function readPaperLedger(
  store: PaperLedgerStore,
): Promise<{ ledger: PaperLedger; failed: boolean }> {
  try {
    return parseStoredPaperLedger(await store.getItem(PAPER_LEDGER_STORAGE_KEY));
  } catch {
    return { ledger: EMPTY_PAPER_LEDGER, failed: true };
  }
}

export async function savePaperLedger(
  store: PaperLedgerStore,
  ledger: PaperLedger,
): Promise<boolean> {
  try {
    await store.setItem(PAPER_LEDGER_STORAGE_KEY, JSON.stringify(ledger));
    return true;
  } catch {
    return false;
  }
}
