import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, inArray, lt, or } from 'drizzle-orm';

import type { MarketToken } from '../../features/market/contracts';
import {
  estimateSolForTokenAtomic,
  estimateTokenAtomicForSol,
  type TokenPrice,
} from '../../features/market/price';
import {
  PaperAccountSchema,
  PaperCashPageSchema,
  PaperCashResultSchema,
  PaperOrderPageSchema,
  PaperOrderResultSchema,
  type PaperAccount,
  type PaperCashCreate,
  type PaperCashPage,
  type PaperCashResult,
  type PaperOrderCreate,
  type PaperOrderPage,
  type PaperOrderResult,
} from '../../features/portfolio/contracts';
import type { MarketDatabase } from '../database/client';
import {
  marketTokens,
  paperOrders,
  portfolioLedgerEntries,
  portfolios,
} from '../database/schema';
import { getMarketToken } from '../market/repository';
import {
  derivePaperAccount,
  heldQuantityAtomic,
  paperCashFingerprint,
  paperFillFingerprint,
  SOL_DECIMALS,
  SOL_MINT,
  type LedgerEntryLike,
} from './ledger';

/**
 * Server paper-trading service (spec 0018). Every mutation runs in one
 * database transaction after locking the portfolio row, checks the
 * idempotency key, derives balances from the ledger, and writes the
 * order plus its ledger entries atomically. Nothing is signed or
 * submitted on chain; swap fee is zero in v1 and stated as such.
 */

export class PaperServiceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PaperServiceError';
  }
}

export interface PaperServiceDeps {
  db: MarketDatabase;
  /** Live spot read for a discovered token (shared with the price route). */
  readSpotPrice: (token: MarketToken) => Promise<TokenPrice>;
}

type PaperOrderRow = typeof paperOrders.$inferSelect;

const ZERO_FEE_MODEL = 'zero-swap-fee-v1' as const;

function normalizeAtomic(value: string): string {
  return BigInt(value).toString();
}

function toOrderResult(row: PaperOrderRow, duplicate: boolean): PaperOrderResult {
  return PaperOrderResultSchema.parse({
    id: row.id,
    idempotencyKey: row.idempotencyKey,
    mint: row.mint,
    side: row.side === 'sell' ? 'sell' : 'buy',
    status: 'filled',
    tokenQuantityAtomic: row.tokenQuantityAtomic,
    tokenDecimals: row.tokenDecimals,
    grossSolLamports: row.grossSolLamports,
    swapFeeLamports: '0',
    feeModel: ZERO_FEE_MODEL,
    spotSolPerToken: row.spotSolPerToken,
    virtualSolLamports: row.virtualSolLamports,
    virtualTokenAtomic: row.virtualTokenAtomic,
    bondingCurve: row.bondingCurve,
    occurredAt: row.occurredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    duplicate,
  });
}

function sameOrderRequest(row: PaperOrderRow, input: PaperOrderCreate): boolean {
  return (
    row.mint === input.mint &&
    row.side === input.side &&
    (row.requestedSolLamports ?? null) === (input.solLamports ? normalizeAtomic(input.solLamports) : null) &&
    (row.requestedTokenAtomic ?? null) === (input.tokenAtomic ? normalizeAtomic(input.tokenAtomic) : null)
  );
}

interface OrderCursor {
  occurredAt: Date;
  id: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function decodeOrderCursor(cursor: string): OrderCursor {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      occurredAt?: unknown;
      id?: unknown;
    };
    const occurredAt = typeof value.occurredAt === 'string' ? new Date(value.occurredAt) : null;
    if (!occurredAt || !Number.isFinite(occurredAt.getTime())) throw new Error('bad occurredAt');
    if (typeof value.id !== 'string' || !UUID_PATTERN.test(value.id)) throw new Error('bad id');
    return { occurredAt, id: value.id };
  } catch {
    throw new PaperServiceError(400, 'INVALID_CURSOR', 'The order page cursor is invalid.');
  }
}

function encodeOrderCursor(row: PaperOrderRow): string {
  return Buffer.from(
    JSON.stringify({ occurredAt: row.occurredAt.toISOString(), id: row.id }),
  ).toString('base64url');
}

interface CashCursor {
  occurredAt: Date;
  id: string;
}

const CASH_CURSOR_MESSAGE = 'The cash page cursor is invalid.';

function decodeCashCursor(cursor: string): CashCursor {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      occurredAt?: unknown;
      id?: unknown;
    };
    const occurredAt = typeof value.occurredAt === 'string' ? new Date(value.occurredAt) : null;
    if (!occurredAt || !Number.isFinite(occurredAt.getTime())) throw new Error('bad occurredAt');
    if (typeof value.id !== 'string' || !UUID_PATTERN.test(value.id)) throw new Error('bad id');
    return { occurredAt, id: value.id };
  } catch {
    throw new PaperServiceError(400, 'INVALID_CURSOR', CASH_CURSOR_MESSAGE);
  }
}

function encodeCashCursor(row: { occurredAt: Date; id: string }): string {
  return Buffer.from(
    JSON.stringify({ occurredAt: row.occurredAt.toISOString(), id: row.id }),
  ).toString('base64url');
}

export function createPaperService({ db, readSpotPrice }: PaperServiceDeps) {
  async function ensurePaperPortfolio(userId: string): Promise<string> {
    await db
      .insert(portfolios)
      .values({ ownerUserId: userId, mode: 'paper' })
      .onConflictDoNothing({ target: [portfolios.ownerUserId, portfolios.mode] });
    const [row] = await db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.ownerUserId, userId), eq(portfolios.mode, 'paper')))
      .limit(1);
    if (!row) {
      throw new PaperServiceError(503, 'PORTFOLIO_UNAVAILABLE', 'Paper portfolio is unavailable.');
    }
    return row.id;
  }

  async function findOrder(
    executor: MarketDatabase | TransactionExecutor,
    portfolioId: string,
    idempotencyKey: string,
  ): Promise<PaperOrderRow | undefined> {
    const [row] = await executor
      .select()
      .from(paperOrders)
      .where(
        and(
          eq(paperOrders.portfolioId, portfolioId),
          eq(paperOrders.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);
    return row;
  }

  async function loadEntries(
    executor: MarketDatabase | TransactionExecutor,
    portfolioId: string,
  ): Promise<LedgerEntryLike[]> {
    return executor
      .select()
      .from(portfolioLedgerEntries)
      .where(eq(portfolioLedgerEntries.portfolioId, portfolioId))
      .orderBy(
        asc(portfolioLedgerEntries.occurredAt),
        asc(portfolioLedgerEntries.sourceKey),
        asc(portfolioLedgerEntries.entryIndex),
      );
  }

  async function lockPortfolio(
    tx: TransactionExecutor,
    portfolioId: string,
  ): Promise<void> {
    const [row] = await tx
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(eq(portfolios.id, portfolioId))
      .for('update');
    if (!row) {
      throw new PaperServiceError(503, 'PORTFOLIO_UNAVAILABLE', 'Paper portfolio is unavailable.');
    }
  }

  async function getAccount(userId: string): Promise<PaperAccount> {
    const portfolioId = await ensurePaperPortfolio(userId);
    const derived = derivePaperAccount(await loadEntries(db, portfolioId));

    const mints = derived.positions.map((position) => position.mint);
    const metaByMint = new Map<string, { symbol: string; name: string }>();
    if (mints.length > 0) {
      const rows = await db
        .select({ mint: marketTokens.mint, symbol: marketTokens.symbol, name: marketTokens.name })
        .from(marketTokens)
        .where(inArray(marketTokens.mint, mints));
      for (const row of rows) metaByMint.set(row.mint, { symbol: row.symbol, name: row.name });
    }

    return PaperAccountSchema.parse({
      mode: 'paper',
      cashLamports: derived.cashLamports,
      positions: derived.positions.map((position) => {
        const meta = metaByMint.get(position.mint);
        return {
          mint: position.mint,
          symbol: meta?.symbol ?? '',
          name: meta?.name ?? `${position.mint.slice(0, 4)}…${position.mint.slice(-4)}`,
          tokenDecimals: position.tokenDecimals,
          quantityAtomic: position.quantityAtomic,
          costBasisLamports: position.costBasisLamports,
          realizedPnlLamports: position.realizedPnlLamports,
        };
      }),
      swapFeeLamports: '0',
      feeModel: ZERO_FEE_MODEL,
    });
  }

  async function listOrders(
    userId: string,
    options: { limit: number; cursor?: string },
  ): Promise<PaperOrderPage> {
    const portfolioId = await ensurePaperPortfolio(userId);
    const cursor = options.cursor ? decodeOrderCursor(options.cursor) : undefined;
    const conditions = cursor
      ? and(
          eq(paperOrders.portfolioId, portfolioId),
          or(
            lt(paperOrders.occurredAt, cursor.occurredAt),
            and(
              eq(paperOrders.occurredAt, cursor.occurredAt),
              lt(paperOrders.id, cursor.id),
            ),
          ),
        )
      : eq(paperOrders.portfolioId, portfolioId);

    const rows = await db
      .select()
      .from(paperOrders)
      .where(conditions)
      .orderBy(desc(paperOrders.occurredAt), desc(paperOrders.id))
      .limit(options.limit + 1);

    const page = rows.slice(0, options.limit);
    const last = page.at(-1);
    return PaperOrderPageSchema.parse({
      orders: page.map((row) => toOrderResult(row, false)),
      nextCursor: rows.length > options.limit && last ? encodeOrderCursor(last) : null,
    });
  }

  /**
   * Paginated paper cash history (deposits/withdrawals), newest first.
   * Reads the single ledger entry per cash move; `amountLamports` is the
   * positive moved amount and direction comes from the activity type.
   */
  async function listCashMovements(
    userId: string,
    options: { limit: number; cursor?: string },
  ): Promise<PaperCashPage> {
    const portfolioId = await ensurePaperPortfolio(userId);
    const cursor = options.cursor ? decodeCashCursor(options.cursor) : undefined;
    const base = and(
      eq(portfolioLedgerEntries.portfolioId, portfolioId),
      eq(portfolioLedgerEntries.sourceKind, 'paper_cash'),
      eq(portfolioLedgerEntries.entryIndex, 0),
    );
    const conditions = cursor
      ? and(
          base,
          or(
            lt(portfolioLedgerEntries.occurredAt, cursor.occurredAt),
            and(
              eq(portfolioLedgerEntries.occurredAt, cursor.occurredAt),
              lt(portfolioLedgerEntries.id, cursor.id),
            ),
          ),
        )
      : base;

    const rows = await db
      .select()
      .from(portfolioLedgerEntries)
      .where(conditions)
      .orderBy(desc(portfolioLedgerEntries.occurredAt), desc(portfolioLedgerEntries.id))
      .limit(options.limit + 1);

    const page = rows.slice(0, options.limit);
    const last = page.at(-1);
    return PaperCashPageSchema.parse({
      movements: page.map((row) => ({
        idempotencyKey: row.sourceKey,
        direction: row.activityType === 'cash_withdrawal' ? 'withdraw' : 'deposit',
        amountLamports: BigInt(row.quantityDeltaAtomic) < 0n
          ? (-BigInt(row.quantityDeltaAtomic)).toString()
          : row.quantityDeltaAtomic,
        occurredAt: row.occurredAt.toISOString(),
      })),
      nextCursor: rows.length > options.limit && last ? encodeCashCursor(last) : null,
    });
  }

  async function createOrder(
    userId: string,
    rawInput: PaperOrderCreate,
  ): Promise<PaperOrderResult> {
    const input: PaperOrderCreate = {
      ...rawInput,
      solLamports: rawInput.solLamports ? normalizeAtomic(rawInput.solLamports) : undefined,
      tokenAtomic: rawInput.tokenAtomic ? normalizeAtomic(rawInput.tokenAtomic) : undefined,
    };
    if (input.side === 'buy' && (!input.solLamports || input.tokenAtomic)) {
      throw new PaperServiceError(
        400,
        'VALIDATION_FAILED',
        'A buy needs solLamports and must not send tokenAtomic.',
      );
    }
    if (input.side === 'sell' && (!input.tokenAtomic || input.solLamports)) {
      throw new PaperServiceError(
        400,
        'VALIDATION_FAILED',
        'A sell needs tokenAtomic and must not send solLamports.',
      );
    }

    const portfolioId = await ensurePaperPortfolio(userId);

    // Idempotent retry first: an identical retry returns the original
    // fill without re-pricing; a reused key with different values is a
    // conflict. Neither path writes anything.
    const existing = await findOrder(db, portfolioId, input.idempotencyKey);
    if (existing) {
      if (sameOrderRequest(existing, input)) return toOrderResult(existing, true);
      throw new PaperServiceError(
        409,
        'PAPER_ORDER_CONFLICT',
        'This idempotency key was already used with different order values.',
      );
    }

    const token = await getMarketToken(db, input.mint);
    if (!token) {
      throw new PaperServiceError(404, 'TOKEN_NOT_FOUND', 'The token was not found.');
    }

    const price = await readSpotPrice(token);
    if (price.status === 'completed') {
      throw new PaperServiceError(
        422,
        'PAPER_TOKEN_GRADUATED',
        'This token has graduated off the bonding curve, so it cannot be paper traded at a bonding-curve spot price.',
      );
    }
    if (
      price.status !== 'fresh' ||
      price.tokenDecimals === null ||
      !price.virtualSolLamports ||
      !price.virtualTokenAtomic
    ) {
      throw new PaperServiceError(
        422,
        'PAPER_TOKEN_UNPRICEABLE',
        'This token has no usable bonding-curve spot price right now.',
      );
    }

    const tokenDecimals = price.tokenDecimals;
    let grossSolLamports: bigint;
    let tokenQuantityAtomic: bigint;
    if (input.side === 'buy') {
      grossSolLamports = BigInt(input.solLamports!);
      const estimated = estimateTokenAtomicForSol(price, grossSolLamports);
      if (estimated === null || estimated <= 0n) {
        throw new PaperServiceError(
          422,
          'PAPER_ORDER_TOO_SMALL',
          'This amount is too small to buy any tokens at the current spot price.',
        );
      }
      tokenQuantityAtomic = estimated;
    } else {
      tokenQuantityAtomic = BigInt(input.tokenAtomic!);
      const estimated = estimateSolForTokenAtomic(price, tokenQuantityAtomic);
      if (estimated === null || estimated <= 0n) {
        throw new PaperServiceError(
          422,
          'PAPER_ORDER_TOO_SMALL',
          'This amount is too small to sell at the current spot price.',
        );
      }
      grossSolLamports = estimated;
    }

    const occurredAt = new Date();
    const swapFeeLamports = 0n;
    const fingerprint = paperFillFingerprint({
      mint: input.mint,
      side: input.side,
      tokenQuantityAtomic: tokenQuantityAtomic.toString(),
      tokenDecimals,
      grossSolLamports: grossSolLamports.toString(),
      swapFeeLamports: swapFeeLamports.toString(),
      occurredAt: occurredAt.toISOString(),
    });
    const orderId = randomUUID();

    let outcome: PaperOrderResult | undefined;
    await db.transaction(async (tx) => {
      await lockPortfolio(tx, portfolioId);

      const raced = await findOrder(tx, portfolioId, input.idempotencyKey);
      if (raced) {
        if (sameOrderRequest(raced, input)) {
          outcome = toOrderResult(raced, true);
          return;
        }
        throw new PaperServiceError(
          409,
          'PAPER_ORDER_CONFLICT',
          'This idempotency key was already used with different order values.',
        );
      }

      const derived = derivePaperAccount(await loadEntries(tx, portfolioId));
      if (input.side === 'buy') {
        if (grossSolLamports + swapFeeLamports > BigInt(derived.cashLamports)) {
          throw new PaperServiceError(
            422,
            'PAPER_INSUFFICIENT_CASH',
            'Insufficient paper cash for this buy. Deposit paper SOL first.',
          );
        }
      } else if (tokenQuantityAtomic > heldQuantityAtomic(derived, input.mint)) {
        throw new PaperServiceError(
          422,
          'PAPER_INSUFFICIENT_POSITION',
          'Insufficient paper position for this sell.',
        );
      }

      const [inserted] = await tx
        .insert(paperOrders)
        .values({
          id: orderId,
          portfolioId,
          idempotencyKey: input.idempotencyKey,
          mint: input.mint,
          side: input.side,
          requestedSolLamports: input.solLamports ?? null,
          requestedTokenAtomic: input.tokenAtomic ?? null,
          tokenQuantityAtomic: tokenQuantityAtomic.toString(),
          tokenDecimals,
          grossSolLamports: grossSolLamports.toString(),
          swapFeeLamports: swapFeeLamports.toString(),
          spotSolPerToken: price.spotSolPerToken,
          virtualSolLamports: price.virtualSolLamports,
          virtualTokenAtomic: price.virtualTokenAtomic,
          bondingCurve: price.bondingCurve,
          status: 'filled',
          fingerprint,
          occurredAt,
        })
        .returning();

      const tokenDelta =
        input.side === 'buy' ? tokenQuantityAtomic : -tokenQuantityAtomic;
      const solDelta =
        input.side === 'buy'
          ? -(grossSolLamports + swapFeeLamports)
          : grossSolLamports - swapFeeLamports;
      await tx.insert(portfolioLedgerEntries).values([
        {
          portfolioId,
          sourceKind: 'paper_fill',
          sourceKey: input.idempotencyKey,
          entryIndex: 0,
          sourceFingerprint: fingerprint,
          activityType: input.side,
          normalizedMint: input.mint,
          tokenDecimals,
          quantityDeltaAtomic: tokenDelta.toString(),
          valueSolLamports: grossSolLamports.toString(),
          swapFeeLamports: swapFeeLamports.toString(),
          occurredAt,
        },
        {
          portfolioId,
          sourceKind: 'paper_fill',
          sourceKey: input.idempotencyKey,
          entryIndex: 1,
          sourceFingerprint: fingerprint,
          activityType: input.side,
          normalizedMint: SOL_MINT,
          tokenDecimals: SOL_DECIMALS,
          quantityDeltaAtomic: solDelta.toString(),
          valueSolLamports: null,
          swapFeeLamports: null,
          occurredAt,
        },
      ]);

      outcome = toOrderResult(inserted!, false);
    });

    return outcome!;
  }

  async function moveCash(userId: string, rawInput: PaperCashCreate): Promise<PaperCashResult> {
    const amountLamports = normalizeAtomic(rawInput.amountLamports);
    const direction = rawInput.direction;
    const fingerprint = paperCashFingerprint({ direction, amountLamports });
    const portfolioId = await ensurePaperPortfolio(userId);
    const occurredAt = new Date();

    let outcome: PaperCashResult | undefined;
    await db.transaction(async (tx) => {
      await lockPortfolio(tx, portfolioId);
      const derived = derivePaperAccount(await loadEntries(tx, portfolioId));
      const cash = BigInt(derived.cashLamports);

      const [existingEntry] = await tx
        .select()
        .from(portfolioLedgerEntries)
        .where(
          and(
            eq(portfolioLedgerEntries.portfolioId, portfolioId),
            eq(portfolioLedgerEntries.sourceKind, 'paper_cash'),
            eq(portfolioLedgerEntries.sourceKey, rawInput.idempotencyKey),
            eq(portfolioLedgerEntries.entryIndex, 0),
          ),
        )
        .limit(1);
      if (existingEntry) {
        if (existingEntry.sourceFingerprint === fingerprint) {
          outcome = PaperCashResultSchema.parse({
            idempotencyKey: rawInput.idempotencyKey,
            direction,
            amountLamports,
            cashLamports: cash.toString(),
            occurredAt: existingEntry.occurredAt.toISOString(),
            duplicate: true,
          });
          return;
        }
        throw new PaperServiceError(
          409,
          'PAPER_CASH_CONFLICT',
          'This idempotency key was already used with different cash values.',
        );
      }

      const amount = BigInt(amountLamports);
      let nextCash: bigint;
      if (direction === 'deposit') {
        nextCash = cash + amount;
      } else {
        if (amount > cash) {
          throw new PaperServiceError(
            422,
            'PAPER_INSUFFICIENT_CASH',
            'Insufficient paper cash for this withdrawal.',
          );
        }
        nextCash = cash - amount;
      }

      await tx.insert(portfolioLedgerEntries).values({
        portfolioId,
        sourceKind: 'paper_cash',
        sourceKey: rawInput.idempotencyKey,
        entryIndex: 0,
        sourceFingerprint: fingerprint,
        activityType: direction === 'deposit' ? 'cash_deposit' : 'cash_withdrawal',
        normalizedMint: SOL_MINT,
        tokenDecimals: SOL_DECIMALS,
        quantityDeltaAtomic: (direction === 'deposit' ? amount : -amount).toString(),
        valueSolLamports: null,
        swapFeeLamports: null,
        occurredAt,
      });

      outcome = PaperCashResultSchema.parse({
        idempotencyKey: rawInput.idempotencyKey,
        direction,
        amountLamports,
        cashLamports: nextCash.toString(),
        occurredAt: occurredAt.toISOString(),
        duplicate: false,
      });
    });

    return outcome!;
  }

  return { getAccount, listOrders, listCashMovements, createOrder, moveCash };
}

export type PaperService = ReturnType<typeof createPaperService>;

/** Transaction executor alias (the callback form of `db.transaction`). */
type TransactionExecutor = Parameters<Parameters<MarketDatabase['transaction']>[0]>[0];
