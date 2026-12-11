import { and, desc, eq, lt, or, sql } from 'drizzle-orm';

import {
  TrackedWalletEntrySchema,
  TrackedWalletListPageSchema,
  TrackedWalletTradesPageSchema,
  TrackedSyncResultSchema,
  type TrackedWalletEntry,
  type TrackedSyncResult,
} from '../../features/tracked-wallet/contracts';
import { parseSolanaPublicKey, shortAddressLabel } from '../../features/portfolio/wallet';
import type { MarketDatabase } from '../database/client';
import {
  marketTokens,
  portfolioAuditEvents,
  portfolioJobs,
  trackedWalletMetrics,
  trackedWalletTrades,
  trackedWallets,
  users,
} from '../database/schema';
import { ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE } from '../live/service';
import { WRAPPED_SOL_MINT } from '../live/decoder';
import { SOL_MINT } from '../paper/ledger';

export class TrackedServiceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'TrackedServiceError';
  }
}

export const MAX_TRACKED_WALLETS = 25;
const SYNC_COOLDOWN_MS = 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface TrackedServiceDeps {
  db: MarketDatabase;
  now?: () => Date;
}

type WalletRow = typeof trackedWallets.$inferSelect;
type MetricsRow = typeof trackedWalletMetrics.$inferSelect;
type JobRow = typeof portfolioJobs.$inferSelect;

function initialMetrics(walletId: string, computedAt: Date): MetricsRow {
  return {
    trackedWalletId: walletId,
    closedTradeCount: 0,
    totalTradeCount: 0,
    winCount: 0,
    lossCount: 0,
    realizedKnownLamports: null,
    basisStatus: 'unknown',
    averageHoldSeconds: null,
    firstTradeAt: null,
    lastTradeAt: null,
    lastActiveAt: null,
    eligible: false,
    historyIncomplete: false,
    computedAt,
  };
}

function toEntry(wallet: WalletRow, metrics: MetricsRow): TrackedWalletEntry {
  return TrackedWalletEntrySchema.parse({
    id: wallet.id,
    walletAddress: wallet.walletAddress,
    label: wallet.label,
    syncState: wallet.syncState,
    lastSyncRequestedAt: wallet.lastSyncRequestedAt?.toISOString() ?? null,
    lastSyncedAt: wallet.lastSyncedAt?.toISOString() ?? null,
    metrics: {
      closedTradeCount: metrics.closedTradeCount,
      totalTradeCount: metrics.totalTradeCount,
      winCount: metrics.winCount,
      lossCount: metrics.lossCount,
      realizedKnownLamports: metrics.realizedKnownLamports,
      basisStatus: metrics.basisStatus,
      averageHoldSeconds: metrics.averageHoldSeconds,
      firstTradeAt: metrics.firstTradeAt?.toISOString() ?? null,
      lastTradeAt: metrics.lastTradeAt?.toISOString() ?? null,
      lastActiveAt: metrics.lastActiveAt?.toISOString() ?? null,
      eligible: metrics.eligible,
      historyIncomplete: metrics.historyIncomplete,
      computedAt: metrics.computedAt.toISOString(),
    },
  });
}

function toSyncResult(wallet: WalletRow, job: JobRow | undefined): TrackedSyncResult {
  return TrackedSyncResultSchema.parse({
    jobId: job?.id ?? null,
    syncState: job ? (job.status === 'running' ? 'running' : 'queued') : wallet.syncState,
    walletAddress: wallet.walletAddress,
    lastSyncRequestedAt: wallet.lastSyncRequestedAt?.toISOString() ?? null,
    lastSyncedAt: wallet.lastSyncedAt?.toISOString() ?? null,
  });
}

type SortTuple = {
  eligible: boolean;
  perClosed: { num: bigint; den: bigint } | null;
  lastActiveMs: number | null;
  id: string;
};

function tupleOf(entry: TrackedWalletEntry): SortTuple {
  const m = entry.metrics;
  const perClosed =
    m.eligible && m.realizedKnownLamports !== null && m.closedTradeCount > 0
      ? { num: BigInt(m.realizedKnownLamports), den: BigInt(m.closedTradeCount) }
      : null;
  return {
    eligible: m.eligible,
    perClosed,
    lastActiveMs: m.lastActiveAt ? Date.parse(m.lastActiveAt) : null,
    id: entry.id,
  };
}

function compareTuples(a: SortTuple, b: SortTuple): number {
  if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
  if (a.eligible && b.eligible) {
    if (a.perClosed && b.perClosed) {
      const left = a.perClosed.num * b.perClosed.den;
      const right = b.perClosed.num * a.perClosed.den;
      if (left !== right) return left > right ? -1 : 1;
    } else if (a.perClosed) return -1;
    else if (b.perClosed) return 1;
  } else {
    if (a.lastActiveMs !== null && b.lastActiveMs !== null) {
      if (a.lastActiveMs !== b.lastActiveMs) return b.lastActiveMs - a.lastActiveMs;
    } else if (a.lastActiveMs !== null) return -1;
    else if (b.lastActiveMs !== null) return 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function encodeListCursor(tuple: SortTuple): string {
  return Buffer.from(
    JSON.stringify({
      e: tuple.eligible ? 1 : 0,
      pc: tuple.perClosed ? `${tuple.perClosed.num}/${tuple.perClosed.den}` : null,
      la: tuple.lastActiveMs !== null ? new Date(tuple.lastActiveMs).toISOString() : null,
      id: tuple.id,
    }),
    'utf8',
  ).toString('base64url');
}

function decodeListCursor(cursor: string): SortTuple {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      e?: unknown; pc?: unknown; la?: unknown; id?: unknown;
    };
    if ((value.e !== 0 && value.e !== 1) || typeof value.id !== 'string' || !UUID_PATTERN.test(value.id)) {
      throw new Error('bad cursor');
    }
    let perClosed: SortTuple['perClosed'] = null;
    if (value.pc !== null && value.pc !== undefined) {
      if (typeof value.pc !== 'string') throw new Error('bad cursor');
      const parts = value.pc.split('/');
      if (parts.length !== 2) throw new Error('bad cursor');
      if (!/^-?\d+$/.test(parts[0]!) || !/^\d+$/.test(parts[1]!)) throw new Error('bad cursor');
      const den = BigInt(parts[1]!);
      if (den <= 0n) throw new Error('bad cursor');
      perClosed = { num: BigInt(parts[0]!), den };
    }
    const lastActiveMs =
      value.la === null || value.la === undefined
        ? null
        : typeof value.la === 'string' && Number.isFinite(Date.parse(value.la))
          ? Date.parse(value.la)
          : (() => { throw new Error('bad cursor'); })();
    return { eligible: value.e === 1, perClosed, lastActiveMs, id: value.id };
  } catch {
    throw new TrackedServiceError(400, 'INVALID_CURSOR', 'The tracked wallet list cursor is invalid.');
  }
}

export function normalizeAssetMint(assetMint: string): string {
  return assetMint === WRAPPED_SOL_MINT ? SOL_MINT : assetMint;
}

export function createTrackedService({ db, now = () => new Date() }: TrackedServiceDeps) {
  async function findOwned(userId: string, id: string) {
    const [wallet] = await db
      .select()
      .from(trackedWallets)
      .where(and(eq(trackedWallets.id, id), eq(trackedWallets.ownerUserId, userId)))
      .limit(1);
    if (!wallet) return null;
    const [metrics] = await db
      .select()
      .from(trackedWalletMetrics)
      .where(eq(trackedWalletMetrics.trackedWalletId, id))
      .limit(1);
    return { wallet, metrics: metrics ?? initialMetrics(id, wallet.createdAt) };
  }

  async function addWallet(
    userId: string,
    input: { walletAddress: string; label?: string },
  ): Promise<{ entry: TrackedWalletEntry; created: boolean }> {
    const parsed = parseSolanaPublicKey(input.walletAddress);
    if (!parsed.ok) {
      throw new TrackedServiceError(400, 'INVALID_WALLET_ADDRESS', parsed.error);
    }
    const labelText = input.label?.trim() ?? '';
    if (labelText.length > 64) {
      throw new TrackedServiceError(400, 'INVALID_LABEL', 'Labels can be at most 64 characters.');
    }
    const label = labelText.length > 0 ? labelText : null;
    const requestedAt = now();

    return db.transaction(async (tx) => {
      // Owner row lock: concurrent adds for one user serialise here, so
      // the 25 wallet cap cannot be raced past.
      const [owner] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
        .for('update');
      if (!owner) throw new TrackedServiceError(401, 'SESSION_INVALID', 'Your session is no longer valid.');

      const [existing] = await tx
        .select()
        .from(trackedWallets)
        .where(and(eq(trackedWallets.ownerUserId, userId), eq(trackedWallets.walletAddress, parsed.address)))
        .limit(1);
      if (existing) {
        const [metrics] = await tx
          .select()
          .from(trackedWalletMetrics)
          .where(eq(trackedWalletMetrics.trackedWalletId, existing.id))
          .limit(1);
        return {
          entry: toEntry(existing, metrics ?? initialMetrics(existing.id, existing.createdAt)),
          created: false,
        };
      }

      const existingRows = await tx
        .select({ id: trackedWallets.id })
        .from(trackedWallets)
        .where(eq(trackedWallets.ownerUserId, userId));
      if (existingRows.length >= MAX_TRACKED_WALLETS) {
        throw new TrackedServiceError(
          422,
          'WALLET_LIMIT_REACHED',
          `You can track at most ${MAX_TRACKED_WALLETS} wallets. Remove one before adding another.`,
        );
      }

      const [inserted] = await tx
        .insert(trackedWallets)
        .values({
          ownerUserId: userId,
          walletAddress: parsed.address,
          label,
          syncState: 'queued',
          lastSyncRequestedAt: requestedAt,
        })
        .returning();
      const wallet = inserted!;
      await tx.insert(trackedWalletMetrics).values(initialMetrics(wallet.id, requestedAt));

      const [job] = await tx
        .insert(portfolioJobs)
        .values({
          trackedWalletId: wallet.id,
          jobType: 'live_sync',
          dedupeKey: `tracked:${wallet.id}:sync`,
          status: 'queued',
          payload: { cursor: null, stopAt: null, headMarker: null, walletAddress: parsed.address },
          availableAt: requestedAt,
        })
        .onConflictDoNothing({ target: [portfolioJobs.dedupeKey], where: ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE })
        .returning({ id: portfolioJobs.id });
      void job;

      await tx.insert(portfolioAuditEvents).values([
        { ownerUserId: userId, trackedWalletId: wallet.id, eventType: 'tracked_wallet.added' },
        { ownerUserId: userId, trackedWalletId: wallet.id, eventType: 'tracked_wallet.sync_requested' },
      ]);

      return { entry: toEntry(wallet, initialMetrics(wallet.id, requestedAt)), created: true };
    });
  }

  async function listWallets(userId: string, options: { limit: number; cursor?: string }) {
    const rows = await db
      .select({ wallet: trackedWallets, metrics: trackedWalletMetrics })
      .from(trackedWallets)
      .leftJoin(trackedWalletMetrics, eq(trackedWalletMetrics.trackedWalletId, trackedWallets.id))
      .where(eq(trackedWallets.ownerUserId, userId));
    let entries = rows.map(({ wallet, metrics }) =>
      toEntry(wallet, metrics ?? initialMetrics(wallet.id, wallet.createdAt)),
    );
    entries.sort((a, b) => compareTuples(tupleOf(a), tupleOf(b)));
    if (options.cursor) {
      const mark = decodeListCursor(options.cursor);
      entries = entries.filter((entry) => compareTuples(tupleOf(entry), mark) > 0);
    }
    const page = entries.slice(0, options.limit);
    const hasMore = entries.length > options.limit;
    return TrackedWalletListPageSchema.parse({
      entries: page,
      nextCursor: hasMore ? encodeListCursor(tupleOf(page.at(-1)!)) : null,
    });
  }

  async function getWallet(userId: string, id: string): Promise<TrackedWalletEntry> {
    if (!UUID_PATTERN.test(id)) {
      throw new TrackedServiceError(404, 'TRACKED_WALLET_NOT_FOUND', 'Tracked wallet not found.');
    }
    const found = await findOwned(userId, id);
    if (!found) throw new TrackedServiceError(404, 'TRACKED_WALLET_NOT_FOUND', 'Tracked wallet not found.');
    return toEntry(found.wallet, found.metrics);
  }

  async function listTrades(
    userId: string,
    id: string,
    options: { limit: number; cursor?: string; assetMint?: string },
  ) {
    if (!UUID_PATTERN.test(id)) {
      throw new TrackedServiceError(404, 'TRACKED_WALLET_NOT_FOUND', 'Tracked wallet not found.');
    }
    const found = await findOwned(userId, id);
    if (!found) throw new TrackedServiceError(404, 'TRACKED_WALLET_NOT_FOUND', 'Tracked wallet not found.');

    const conditions = [eq(trackedWalletTrades.trackedWalletId, id)];
    if (options.assetMint) {
      conditions.push(eq(trackedWalletTrades.normalizedMint, normalizeAssetMint(options.assetMint)));
    }
    if (options.cursor) {
      const mark = decodeTradeCursor(options.cursor);
      const cursorCondition = or(
        lt(trackedWalletTrades.occurredAt, mark.occurredAt),
        and(eq(trackedWalletTrades.occurredAt, mark.occurredAt), lt(trackedWalletTrades.id, mark.id)),
      );
      if (cursorCondition) conditions.push(cursorCondition);
    }

    const rows = await db
      .select({
        trade: trackedWalletTrades,
        symbol: marketTokens.symbol,
        name: marketTokens.name,
      })
      .from(trackedWalletTrades)
      .leftJoin(marketTokens, eq(marketTokens.mint, trackedWalletTrades.normalizedMint))
      .where(and(...conditions))
      .orderBy(desc(trackedWalletTrades.occurredAt), desc(trackedWalletTrades.id))
      .limit(options.limit + 1);
    const hasMore = rows.length > options.limit;
    const pageRows = hasMore ? rows.slice(0, options.limit) : rows;

    return TrackedWalletTradesPageSchema.parse({
      trades: pageRows.map(({ trade, symbol, name }) => ({
        id: trade.id,
        activityType: trade.activityType,
        normalizedMint: trade.normalizedMint,
        sourceMint: trade.sourceMint,
        tokenDecimals: trade.tokenDecimals,
        quantityDeltaAtomic: trade.quantityDeltaAtomic,
        valueSolLamports: trade.valueSolLamports,
        swapFeeLamports: trade.swapFeeLamports,
        timestamp: trade.occurredAt.toISOString(),
        basisStatus: trade.basisStatus,
        symbol: symbol ?? '',
        name: name ?? shortAddressLabel(trade.normalizedMint),
      })),
      nextCursor: hasMore ? encodeTradeCursor(pageRows.at(-1)!.trade) : null,
    });
  }

  async function requestSync(
    userId: string,
    id: string,
  ): Promise<{ result: TrackedSyncResult; status: 200 | 202 }> {
    if (!UUID_PATTERN.test(id)) {
      throw new TrackedServiceError(404, 'TRACKED_WALLET_NOT_FOUND', 'Tracked wallet not found.');
    }
    const requestedAt = now();
    return db.transaction(async (tx) => {
      const [wallet] = await tx
        .select()
        .from(trackedWallets)
        .where(and(eq(trackedWallets.id, id), eq(trackedWallets.ownerUserId, userId)))
        .limit(1)
        .for('update');
      if (!wallet) throw new TrackedServiceError(404, 'TRACKED_WALLET_NOT_FOUND', 'Tracked wallet not found.');

      const [activeJob] = await tx
        .select()
        .from(portfolioJobs)
        .where(
          and(
            eq(portfolioJobs.trackedWalletId, id),
            sql`${portfolioJobs.status} IN ('queued', 'running', 'retry_wait')`,
          ),
        )
        .orderBy(desc(portfolioJobs.createdAt))
        .limit(1);
      if (activeJob) return { result: toSyncResult(wallet, activeJob), status: 200 as const };

      if (wallet.lastSyncRequestedAt) {
        const elapsed = requestedAt.getTime() - wallet.lastSyncRequestedAt.getTime();
        if (elapsed < SYNC_COOLDOWN_MS) {
          const retryAfterSeconds = Math.ceil((SYNC_COOLDOWN_MS - elapsed) / 1000);
          throw new TrackedServiceError(
            429,
            'SYNC_RATE_LIMITED',
            `Wait ${retryAfterSeconds} seconds before requesting another sync.`,
            retryAfterSeconds,
          );
        }
      }

      const resumeCursor = wallet.syncState === 'incomplete' ? wallet.lastResumeCursor : null;
      const [inserted] = await tx
        .insert(portfolioJobs)
        .values({
          trackedWalletId: wallet.id,
          jobType: 'live_sync',
          dedupeKey: `tracked:${wallet.id}:sync`,
          status: 'queued',
          payload: {
            cursor: resumeCursor,
            // Resume of an incomplete run keeps the boundary that run
            // stopped at, so an incremental gap does not re-page the
            // already-saved history. A first backfill has no boundary.
            stopAt: resumeCursor
              ? (wallet.lastResumeBoundary ?? null)
              : (wallet.lastHeadSignature ?? null),
            headMarker: resumeCursor ? (wallet.lastHeadSignature ?? null) : null,
            walletAddress: wallet.walletAddress,
          },
          availableAt: requestedAt,
        })
        .onConflictDoNothing({ target: [portfolioJobs.dedupeKey], where: ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE })
        .returning({ id: portfolioJobs.id });

      if (!inserted) {
        const [winner] = await tx
          .select()
          .from(portfolioJobs)
          .where(
            and(
              eq(portfolioJobs.trackedWalletId, id),
              sql`${portfolioJobs.status} IN ('queued', 'running', 'retry_wait')`,
            ),
          )
          .orderBy(desc(portfolioJobs.createdAt))
          .limit(1);
        return { result: toSyncResult(wallet, winner), status: 200 as const };
      }

      await tx
        .update(trackedWallets)
        .set({ syncState: 'queued', lastSyncRequestedAt: requestedAt, updatedAt: requestedAt })
        .where(eq(trackedWallets.id, wallet.id));
      await tx.insert(portfolioAuditEvents).values({
        ownerUserId: userId,
        trackedWalletId: wallet.id,
        eventType: 'tracked_wallet.sync_requested',
      });
      const [job] = await tx.select().from(portfolioJobs).where(eq(portfolioJobs.id, inserted.id)).limit(1);
      return {
        result: toSyncResult({ ...wallet, syncState: 'queued', lastSyncRequestedAt: requestedAt }, job),
        status: 202 as const,
      };
    });
  }

  async function deleteWallet(userId: string, id: string): Promise<void> {
    if (!UUID_PATTERN.test(id)) return;
    await db.transaction(async (tx) => {
      const [wallet] = await tx
        .select({ id: trackedWallets.id })
        .from(trackedWallets)
        .where(and(eq(trackedWallets.id, id), eq(trackedWallets.ownerUserId, userId)))
        .limit(1)
        .for('update');
      if (!wallet) return;
      await tx.insert(portfolioAuditEvents).values({
        ownerUserId: userId,
        trackedWalletId: wallet.id,
        eventType: 'tracked_wallet.deleted',
      });
      await tx.delete(trackedWallets).where(eq(trackedWallets.id, wallet.id));
    });
  }

  return { addWallet, listWallets, getWallet, listTrades, requestSync, deleteWallet };
}

export type TrackedService = ReturnType<typeof createTrackedService>;

function encodeTradeCursor(row: { occurredAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ occurredAt: row.occurredAt.toISOString(), id: row.id }), 'utf8').toString('base64url');
}

function decodeTradeCursor(cursor: string): { occurredAt: Date; id: string } {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      occurredAt?: unknown; id?: unknown;
    };
    const occurredAt = typeof value.occurredAt === 'string' ? new Date(value.occurredAt) : null;
    if (!occurredAt || !Number.isFinite(occurredAt.getTime())) throw new Error('bad cursor');
    if (typeof value.id !== 'string' || !UUID_PATTERN.test(value.id)) throw new Error('bad cursor');
    return { occurredAt, id: value.id };
  } catch {
    throw new TrackedServiceError(400, 'INVALID_CURSOR', 'The tracked wallet trades cursor is invalid.');
  }
}
