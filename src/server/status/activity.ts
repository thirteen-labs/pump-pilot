import { and, asc, desc, eq, gt, inArray, lt, or } from 'drizzle-orm';

import {
  ACTIVITY_CATEGORIES,
  ActivityPageSchema,
  type ActivityCategory,
  type ActivityEvent,
  type ActivityPage,
  type ActivitySource,
} from '../../features/status/contracts';
import { formatLamportsToSol } from '../../features/portfolio/wallet';
import { formatAtomicAmount } from '../../features/portfolio/paper-ledger';
import type { MarketDatabase } from '../database/client';
import { marketTokens, paperOrders, portfolioLedgerEntries, portfolios } from '../database/schema';
import { SOL_DECIMALS } from '../paper/ledger';
import {
  activityCursorMatchesTypes,
  ActivityCursorInvalidError,
  decodeActivityCursor,
  effectiveActivityTypes,
  encodeActivityCursor,
  mergeActivityEvents,
  type ActivitySourceCursor,
} from './activity-feed';

/**
 * Merged authenticated Activity feed (spec 0011): the signed-in user's
 * paper executions and cash movements from their own ledger, in one
 * stable time order with cursor paging. Signal, risk-event, and
 * service-incident sources have no contract yet and are reported
 * unavailable — never empty — until those features ship. This read is
 * side-effect free: it never creates a portfolio row.
 */

export interface StatusActivityDeps {
  db: MarketDatabase;
  now?: () => Date;
}

type PaperOrderRow = typeof paperOrders.$inferSelect;
type CashEntryRow = typeof portfolioLedgerEntries.$inferSelect;

function shortMintLabel(mint: string): string {
  return mint.length > 10 ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : mint;
}

export function createStatusActivityService({ db, now = () => new Date() }: StatusActivityDeps) {
  async function fetchExecutions(
    portfolioId: string,
    mark: ActivitySourceCursor | null,
    limit: number,
  ): Promise<PaperOrderRow[]> {
    const conditions = mark
      ? and(
          eq(paperOrders.portfolioId, portfolioId),
          or(
            lt(paperOrders.occurredAt, new Date(mark.occurredAt)),
            and(
              eq(paperOrders.occurredAt, new Date(mark.occurredAt)),
              gt(paperOrders.id, mark.id),
            ),
          ),
        )
      : eq(paperOrders.portfolioId, portfolioId);
    return db
      .select()
      .from(paperOrders)
      .where(conditions)
      .orderBy(desc(paperOrders.occurredAt), asc(paperOrders.id))
      .limit(limit + 1);
  }

  async function fetchCash(
    portfolioId: string,
    mark: ActivitySourceCursor | null,
    limit: number,
  ): Promise<CashEntryRow[]> {
    const base = and(
      eq(portfolioLedgerEntries.portfolioId, portfolioId),
      eq(portfolioLedgerEntries.sourceKind, 'paper_cash'),
      eq(portfolioLedgerEntries.entryIndex, 0),
    );
    const conditions = mark
      ? and(
          base,
          or(
            lt(portfolioLedgerEntries.occurredAt, new Date(mark.occurredAt)),
            and(
              eq(portfolioLedgerEntries.occurredAt, new Date(mark.occurredAt)),
              gt(portfolioLedgerEntries.sourceKey, mark.id),
            ),
          ),
        )
      : base;
    return db
      .select()
      .from(portfolioLedgerEntries)
      .where(conditions)
      .orderBy(desc(portfolioLedgerEntries.occurredAt), asc(portfolioLedgerEntries.sourceKey))
      .limit(limit + 1);
  }

  async function latestExecutionAt(portfolioId: string): Promise<Date | null> {
    const [row] = await db
      .select({ occurredAt: paperOrders.occurredAt })
      .from(paperOrders)
      .where(eq(paperOrders.portfolioId, portfolioId))
      .orderBy(desc(paperOrders.occurredAt))
      .limit(1);
    return row?.occurredAt ?? null;
  }

  async function latestCashAt(portfolioId: string): Promise<Date | null> {
    const [row] = await db
      .select({ occurredAt: portfolioLedgerEntries.occurredAt })
      .from(portfolioLedgerEntries)
      .where(
        and(
          eq(portfolioLedgerEntries.portfolioId, portfolioId),
          eq(portfolioLedgerEntries.sourceKind, 'paper_cash'),
          eq(portfolioLedgerEntries.entryIndex, 0),
        ),
      )
      .orderBy(desc(portfolioLedgerEntries.occurredAt))
      .limit(1);
    return row?.occurredAt ?? null;
  }

  async function getActivity(
    userId: string,
    options: { limit: number; types?: ActivityCategory[]; cursor?: string },
  ): Promise<ActivityPage> {
    const requestedTypes: ActivityCategory[] = options.types?.length
      ? [...new Set(options.types)].sort()
      : [...ACTIVITY_CATEGORIES].sort();
    const effective = effectiveActivityTypes(options.types);

    let cursorState: ReturnType<typeof decodeActivityCursor> | null = null;
    if (options.cursor) {
      cursorState = decodeActivityCursor(options.cursor);
      if (!activityCursorMatchesTypes(cursorState, requestedTypes)) {
        throw new ActivityCursorInvalidError('The activity page cursor does not match the requested filter.');
      }
    }

    const readAt = now();
    const [portfolio] = await db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.ownerUserId, userId), eq(portfolios.mode, 'paper')))
      .limit(1);

    const unavailable = (category: ActivityCategory): ActivitySource => ({
      category,
      status: 'unavailable',
      asOf: null,
    });

    if (!portfolio) {
      return ActivityPageSchema.parse({
        events: [],
        sources: ACTIVITY_CATEGORIES.map((category) =>
          category === 'execution' || category === 'cash'
            ? { category, status: 'empty' as const, asOf: readAt.toISOString() }
            : unavailable(category),
        ),
        nextCursor: null,
      });
    }
    const portfolioId = portfolio.id;

    let executionRows: PaperOrderRow[] = [];
    let cashRows: CashEntryRow[] = [];
    let executionSource: ActivitySource = unavailable('execution');
    let cashSource: ActivitySource = unavailable('cash');

    if (effective.includes('execution')) {
      try {
        executionRows = await fetchExecutions(portfolioId, cursorState?.execution ?? null, options.limit);
        const latest = await latestExecutionAt(portfolioId);
        executionSource = latest
          ? { category: 'execution', status: 'available', asOf: latest.toISOString() }
          : { category: 'execution', status: 'empty', asOf: readAt.toISOString() };
      } catch {
        executionSource = unavailable('execution');
        executionRows = [];
      }
    } else {
      try {
        const latest = await latestExecutionAt(portfolioId);
        executionSource = latest
          ? { category: 'execution', status: 'available', asOf: latest.toISOString() }
          : { category: 'execution', status: 'empty', asOf: readAt.toISOString() };
      } catch {
        executionSource = unavailable('execution');
      }
    }

    if (effective.includes('cash')) {
      try {
        cashRows = await fetchCash(portfolioId, cursorState?.cash ?? null, options.limit);
        const latest = await latestCashAt(portfolioId);
        cashSource = latest
          ? { category: 'cash', status: 'available', asOf: latest.toISOString() }
          : { category: 'cash', status: 'empty', asOf: readAt.toISOString() };
      } catch {
        cashSource = unavailable('cash');
        cashRows = [];
      }
    } else {
      try {
        const latest = await latestCashAt(portfolioId);
        cashSource = latest
          ? { category: 'cash', status: 'available', asOf: latest.toISOString() }
          : { category: 'cash', status: 'empty', asOf: readAt.toISOString() };
      } catch {
        cashSource = unavailable('cash');
      }
    }

    // Token display labels for this page's executions only.
    const mints = [...new Set(executionRows.map((row) => row.mint))];
    const metaByMint = new Map<string, { symbol: string; name: string }>();
    if (mints.length > 0) {
      const rows = await db
        .select({ mint: marketTokens.mint, symbol: marketTokens.symbol, name: marketTokens.name })
        .from(marketTokens)
        .where(inArray(marketTokens.mint, mints));
      for (const row of rows) metaByMint.set(row.mint, { symbol: row.symbol, name: row.name });
    }

    const executionEvents: ActivityEvent[] = executionRows.map((row) => {
      const meta = metaByMint.get(row.mint);
      const label = meta?.symbol || meta?.name || shortMintLabel(row.mint);
      const isBuy = row.side === 'buy';
      return {
        id: `paper_order:${row.id}`,
        category: 'execution' as const,
        type: isBuy ? 'Paper buy' : 'Paper sell',
        label,
        status: 'Filled',
        occurredAt: row.occurredAt.toISOString(),
        amountLamports: isBuy ? `-${row.grossSolLamports}` : row.grossSolLamports,
        mint: row.mint,
        details: [
          { label: 'Side', value: isBuy ? 'Buy' : 'Sell' },
          { label: 'Amount', value: `${formatLamportsToSol(row.grossSolLamports)} SOL` },
          {
            label: 'Tokens',
            value: `${formatAtomicAmount(row.tokenQuantityAtomic, row.tokenDecimals)} ${label}`,
          },
          { label: 'Swap fee', value: '0 SOL (zero-fee paper model)' },
          { label: 'Mint', value: row.mint },
        ],
      };
    });

    const cashEvents: ActivityEvent[] = cashRows.map((row) => {
      const isDeposit = row.activityType === 'cash_deposit';
      const amount = BigInt(row.quantityDeltaAtomic) < 0n ? -BigInt(row.quantityDeltaAtomic) : BigInt(row.quantityDeltaAtomic);
      return {
        id: `paper_cash:${row.sourceKey}`,
        category: 'cash' as const,
        type: isDeposit ? 'Cash deposit' : 'Cash withdrawal',
        label: 'Paper cash',
        status: 'Recorded',
        occurredAt: row.occurredAt.toISOString(),
        amountLamports: row.quantityDeltaAtomic,
        // Cash moves paper SOL itself: there is no token mint (the
        // ledger sentinel is not a mint address), so this stays null.
        mint: null,
        details: [
          { label: 'Direction', value: isDeposit ? 'Deposit' : 'Withdrawal' },
          { label: 'Amount', value: `${formatLamportsToSol(amount)} SOL` },
          { label: 'Asset', value: `SOL (paper, ${SOL_DECIMALS} decimals)` },
        ],
      };
    });

    const page = mergeActivityEvents([...executionEvents, ...cashEvents], options.limit);

    const takenExecutions = page.filter((event) => event.category === 'execution');
    const takenCash = page.filter((event) => event.category === 'cash');
    const hasMore =
      executionRows.length > takenExecutions.length || cashRows.length > takenCash.length;

    let nextCursor: string | null = null;
    if (hasMore) {
      const lastExecution = takenExecutions.at(-1);
      const lastCash = takenCash.at(-1);
      nextCursor = encodeActivityCursor({
        types: requestedTypes,
        execution: lastExecution
          ? { occurredAt: lastExecution.occurredAt, id: lastExecution.id.replace('paper_order:', '') }
          : cursorState?.execution ?? null,
        cash: lastCash
          ? { occurredAt: lastCash.occurredAt, id: lastCash.id.replace('paper_cash:', '') }
          : cursorState?.cash ?? null,
      });
    }

    const sourceByCategory = new Map<ActivityCategory, ActivitySource>([
      ['execution', executionSource],
      ['cash', cashSource],
    ]);

    return ActivityPageSchema.parse({
      events: page,
      sources: ACTIVITY_CATEGORIES.map(
        (category) => sourceByCategory.get(category) ?? unavailable(category),
      ),
      nextCursor,
    });
  }

  return { getActivity };
}

export type StatusActivityService = ReturnType<typeof createStatusActivityService>;
