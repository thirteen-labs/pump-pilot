import { and, asc, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';

import type { MarketToken } from '../../features/market/contracts';
import { estimateSolForTokenAtomic, type TokenPrice } from '../../features/market/price';
import {
  LiveHistoryPageSchema,
  LivePositionsPageSchema,
  LiveSyncResultSchema,
  type BasisStatus,
  type LiveActivityItem,
  type LiveSyncResult,
  type LiveSyncState,
} from '../../features/portfolio/contracts';
import { formatAtomicAmount } from '../../features/portfolio/paper-ledger';
import {
  formatLamportsToSol,
  parseSolanaPublicKey,
  shortAddressLabel,
} from '../../features/portfolio/wallet';
import { mapWithConcurrency } from '../concurrency';
import type { MarketDatabase } from '../database/client';
import {
  marketTokens,
  portfolioAuditEvents,
  portfolioJobs,
  portfolioLedgerEntries,
  portfolios,
} from '../database/schema';
import { SOL_MINT } from '../paper/ledger';
import { deriveLivePositions } from './derive';

/**
 * Read-only Live wallet tracking service (spec 0006 AC-4/AC-7/AC-8).
 * The signed-in user sets one public wallet address; a durable sync job
 * backfills finalized activity into the ledger (see `worker.ts`), and
 * positions/history derive from those entries with unknown basis shown
 * as unknown. No keys are accepted, stored, or used to sign anything.
 * Audit events record event names only — never the address.
 */

export class LiveServiceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'LiveServiceError';
  }
}

export interface LiveServiceDeps {
  db: MarketDatabase;
  readSpotPrice: (token: MarketToken) => Promise<TokenPrice>;
  now?: () => Date;
}

const SYNC_COOLDOWN_MS = 60_000;

// Must match the partial unique index predicate in
// drizzle/0007_live_wallet.sql exactly, or Postgres rejects the
// insert instead of treating a duplicate active job as a conflict.
export const ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE = sql`${portfolioJobs.dedupeKey} IS NOT NULL AND ${portfolioJobs.status} IN ('queued', 'running', 'retry_wait')`;

type PortfolioRow = typeof portfolios.$inferSelect;
type JobRow = typeof portfolioJobs.$inferSelect;

function jobSyncState(job: JobRow | undefined): LiveSyncState | null {
  if (!job) return null;
  return job.status === 'running' ? 'running' : 'queued';
}

function toSyncResult(
  portfolio: PortfolioRow,
  activeJob: JobRow | undefined,
): LiveSyncResult {
  return LiveSyncResultSchema.parse({
    jobId: activeJob?.id ?? null,
    syncState: jobSyncState(activeJob) ?? portfolio.syncState,
    walletAddress: portfolio.walletAddress,
    lastSyncRequestedAt: portfolio.lastSyncRequestedAt?.toISOString() ?? null,
    lastSyncedAt: portfolio.lastSyncedAt?.toISOString() ?? null,
  });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createLiveService({ db, readSpotPrice, now = () => new Date() }: LiveServiceDeps) {
  async function ensureLivePortfolio(userId: string): Promise<PortfolioRow> {
    await db
      .insert(portfolios)
      .values({ ownerUserId: userId, mode: 'live' })
      .onConflictDoNothing({ target: [portfolios.ownerUserId, portfolios.mode] });
    const [row] = await db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.ownerUserId, userId), eq(portfolios.mode, 'live')))
      .limit(1);
    if (!row) {
      throw new LiveServiceError(503, 'PORTFOLIO_UNAVAILABLE', 'Live portfolio is unavailable.');
    }
    return row;
  }

  async function findActiveJob(portfolioId: string): Promise<JobRow | undefined> {
    const [job] = await db
      .select()
      .from(portfolioJobs)
      .where(
        and(
          eq(portfolioJobs.portfolioId, portfolioId),
          sql`${portfolioJobs.status} IN ('queued', 'running', 'retry_wait')`,
        ),
      )
      .orderBy(desc(portfolioJobs.createdAt))
      .limit(1);
    return job;
  }

  /**
   * Shared enqueue path for setting a wallet and requesting a sync.
   * Runs under the portfolio row lock (spec 0006): a changed address
   * during an active sync conflicts, a repeated request returns or
   * joins the active job, and the one-minute cooldown after an accepted
   * request rejects new jobs with 429.
   */
  async function enqueueSync(
    userId: string,
    address: string | null,
  ): Promise<LiveSyncResult> {
    return db.transaction(async (tx) => {
      const [portfolio] = await tx
        .select()
        .from(portfolios)
        .where(and(eq(portfolios.ownerUserId, userId), eq(portfolios.mode, 'live')))
        .limit(1)
        .for('update');
      if (!portfolio) {
        throw new LiveServiceError(503, 'PORTFOLIO_UNAVAILABLE', 'Live portfolio is unavailable.');
      }

      const [activeJob] = await tx
        .select()
        .from(portfolioJobs)
        .where(
          and(
            eq(portfolioJobs.portfolioId, portfolio.id),
            sql`${portfolioJobs.status} IN ('queued', 'running', 'retry_wait')`,
          ),
        )
        .orderBy(desc(portfolioJobs.createdAt))
        .limit(1);

      if (activeJob) {
        if (address !== null && address !== portfolio.walletAddress) {
          throw new LiveServiceError(
            409,
            'SYNC_IN_PROGRESS',
            'A wallet sync is already running. Wait for it to finish before changing the wallet.',
          );
        }
        return toSyncResult(portfolio, activeJob);
      }

      const targetAddress = address ?? portfolio.walletAddress;
      if (!targetAddress) {
        throw new LiveServiceError(
          409,
          'WALLET_NOT_SET',
          'Set a wallet address before syncing.',
        );
      }

      const requestedAt = now();
      if (portfolio.lastSyncRequestedAt) {
        const elapsed = requestedAt.getTime() - portfolio.lastSyncRequestedAt.getTime();
        if (elapsed < SYNC_COOLDOWN_MS) {
          const retryAfterSeconds = Math.ceil((SYNC_COOLDOWN_MS - elapsed) / 1000);
          throw new LiveServiceError(
            429,
            'SYNC_RATE_LIMITED',
            `Wait ${retryAfterSeconds} seconds before requesting another sync.`,
            retryAfterSeconds,
          );
        }
      }

      const addressChanged = targetAddress !== portfolio.walletAddress;
      if (addressChanged) {
        // History belongs to the old address: clear live entries so the
        // new wallet's ledger starts clean (paper rows are untouched).
        await tx
          .delete(portfolioLedgerEntries)
          .where(
            and(
              eq(portfolioLedgerEntries.portfolioId, portfolio.id),
              eq(portfolioLedgerEntries.sourceKind, 'live_chain'),
            ),
          );
        await tx
          .update(portfolios)
          .set({
            walletAddress: targetAddress,
            lastSyncedAt: null,
            lastHeadSignature: null,
            lastResumeCursor: null,
          })
          .where(eq(portfolios.id, portfolio.id));
        await tx.insert(portfolioAuditEvents).values({
          ownerUserId: userId,
          portfolioId: portfolio.id,
          eventType: 'wallet_address_set',
        });
      }

      const dedupeKey = `live_sync:${portfolio.id}`;
      // Resume an incomplete backfill from its deepest processed
      // signature (carrying the original head marker to restore);
      // otherwise start at the head and stop at the last head marker.
      // A changed address starts clean at the new head — the old
      // wallet's cursors were cleared above and must not be reused.
      const resumeCursor =
        !addressChanged && portfolio.syncState === 'incomplete'
          ? portfolio.lastResumeCursor
          : null;
      const [inserted] = await tx
        .insert(portfolioJobs)
        .values({
          portfolioId: portfolio.id,
          jobType: 'live_sync',
          dedupeKey,
          status: 'queued',
          payload: {
            cursor: resumeCursor,
            stopAt: resumeCursor
              ? null
              : addressChanged
                ? null
                : (portfolio.lastHeadSignature ?? null),
            headMarker: resumeCursor ? (portfolio.lastHeadSignature ?? null) : null,
            walletAddress: targetAddress,
          },
          availableAt: requestedAt,
        })
        .onConflictDoNothing({
          target: [portfolioJobs.dedupeKey],
          where: ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE,
        })
        .returning({ id: portfolioJobs.id });

      if (!inserted) {
        // Lost a concurrent enqueue race: return the winning job.
        const [winner] = await tx
          .select()
          .from(portfolioJobs)
          .where(
            and(
              eq(portfolioJobs.portfolioId, portfolio.id),
              sql`${portfolioJobs.status} IN ('queued', 'running', 'retry_wait')`,
            ),
          )
          .orderBy(desc(portfolioJobs.createdAt))
          .limit(1);
        return toSyncResult(
          { ...portfolio, walletAddress: targetAddress },
          winner,
        );
      }

      await tx
        .update(portfolios)
        .set({ syncState: 'queued', lastSyncRequestedAt: requestedAt })
        .where(eq(portfolios.id, portfolio.id));
      await tx.insert(portfolioAuditEvents).values({
        ownerUserId: userId,
        portfolioId: portfolio.id,
        eventType: 'sync_requested',
      });

      const [updated] = await tx
        .select()
        .from(portfolios)
        .where(eq(portfolios.id, portfolio.id))
        .limit(1);
      const [job] = await tx
        .select()
        .from(portfolioJobs)
        .where(eq(portfolioJobs.id, inserted.id))
        .limit(1);
      return toSyncResult(updated ?? portfolio, job);
    });
  }

  /** `PUT /api/portfolios/live/wallet` — validate and set the address. */
  async function setWallet(userId: string, walletAddress: string): Promise<LiveSyncResult> {
    const parsed = parseSolanaPublicKey(walletAddress);
    if (!parsed.ok) {
      throw new LiveServiceError(400, 'INVALID_WALLET_ADDRESS', parsed.error);
    }
    await ensureLivePortfolio(userId);
    return enqueueSync(userId, parsed.address);
  }

  /** `POST /api/portfolios/live/sync` — queue (or join) a sync. */
  async function requestSync(userId: string): Promise<LiveSyncResult> {
    await ensureLivePortfolio(userId);
    return enqueueSync(userId, null);
  }

  async function getLivePositions(
    userId: string,
    options: { limit: number; cursor?: string },
  ) {
    const portfolio = await ensureLivePortfolio(userId);
    // FIFO derivation needs the complete live_chain history for this
    // portfolio, so the input cannot be paged before deriving. Keep
    // the read lean and deterministic: project only derivation fields
    // and order by ledger time/index. Valuation below is bounded to
    // the returned page and runs with capped concurrency.
    const entries = await db
      .select({
        activityType: portfolioLedgerEntries.activityType,
        sourceKind: portfolioLedgerEntries.sourceKind,
        sourceKey: portfolioLedgerEntries.sourceKey,
        entryIndex: portfolioLedgerEntries.entryIndex,
        normalizedMint: portfolioLedgerEntries.normalizedMint,
        sourceMint: portfolioLedgerEntries.sourceMint,
        tokenDecimals: portfolioLedgerEntries.tokenDecimals,
        quantityDeltaAtomic: portfolioLedgerEntries.quantityDeltaAtomic,
        valueSolLamports: portfolioLedgerEntries.valueSolLamports,
        swapFeeLamports: portfolioLedgerEntries.swapFeeLamports,
        occurredAt: portfolioLedgerEntries.occurredAt,
      })
      .from(portfolioLedgerEntries)
      .where(
        and(
          eq(portfolioLedgerEntries.portfolioId, portfolio.id),
          eq(portfolioLedgerEntries.sourceKind, 'live_chain'),
        ),
      )
      .orderBy(asc(portfolioLedgerEntries.occurredAt), asc(portfolioLedgerEntries.entryIndex));
    const derived = deriveLivePositions(entries);

    let start = 0;
    if (options.cursor) {
      const cursorMint = decodeMintCursor(options.cursor);
      start = derived.findIndex((position) => position.normalizedMint > cursorMint);
      if (start === -1) start = derived.length;
    }
    const page = derived.slice(start, start + options.limit);
    const hasMore = start + options.limit < derived.length;

    // Token metadata + bonding curves for this page only.
    const metaByMint = new Map<string, typeof marketTokens.$inferSelect>();
    if (page.length > 0) {
      const rows = await db
        .select()
        .from(marketTokens)
        .where(
          inArray(
            marketTokens.mint,
            page.map((position) => position.normalizedMint),
          ),
        );
      for (const row of rows) metaByMint.set(row.mint, row);
    }

    const valuations = await mapWithConcurrency(page, 4, async (position) => {
      const meta = metaByMint.get(position.normalizedMint);
      let marketValueLamports: bigint | null = null;
      let priceStatus: 'fresh' | 'stale' | 'unpriced' = 'unpriced';
      let priceObservedAt: string | null = null;
      if (position.quantityAtomic > 0n && meta?.bondingCurve) {
        try {
          const token: MarketToken = {
            mint: meta.mint,
            bondingCurve: meta.bondingCurve,
            name: meta.name,
            symbol: meta.symbol,
            creator: meta.creator,
            mintAuthority: meta.mintAuthority,
            freezeAuthority: meta.freezeAuthority,
            supplyAtomic: meta.supplyAtomic,
            riskCapturedAt: meta.riskCapturedAt?.toISOString() ?? null,
            topHolderShareBps: meta.topHolderShareBps,
            largestAccountsReturned: meta.largestAccountsReturned,
            holdersCapturedAt: meta.holdersCapturedAt?.toISOString() ?? null,
            metadataUri: meta.metadataUri,
            createdAtSeconds: meta.createdAtSeconds,
            firstSeenAt: meta.firstSeenAt.toISOString(),
            firstSeenSlot: meta.firstSeenSlot,
          };
          const price = await readSpotPrice(token);
          const value = estimateSolForTokenAtomic(price, position.quantityAtomic);
          if (value !== null) {
            marketValueLamports = value;
            priceStatus = 'fresh';
            priceObservedAt = price.observedAt;
          }
        } catch {
          marketValueLamports = null;
        }
      }
      return { marketValueLamports, priceStatus, priceObservedAt };
    });

    const positions = [];
    for (const [positionIndex, position] of page.entries()) {
      const meta = metaByMint.get(position.normalizedMint);
      const { marketValueLamports, priceStatus, priceObservedAt } = valuations[positionIndex]!;

      const heldQuantity = position.quantityAtomic;
      const knownBasisQuantity =
        heldQuantity > position.unknownBasisQuantityAtomic
          ? heldQuantity - position.unknownBasisQuantityAtomic
          : 0n;
      let unrealizedStatus: BasisStatus;
      let unrealizedSol: string | null;
      if (marketValueLamports === null) {
        unrealizedStatus = heldQuantity === 0n ? 'known' : 'unknown';
        unrealizedSol = heldQuantity === 0n ? '0' : null;
      } else if (position.costBasisStatus === 'known') {
        unrealizedStatus = 'known';
        unrealizedSol = formatLamportsToSol(marketValueLamports - position.knownCostBasisLamports);
      } else if (position.costBasisStatus === 'partial' && heldQuantity > 0n) {
        unrealizedStatus = 'partial';
        const knownMarket =
          (marketValueLamports * knownBasisQuantity) / heldQuantity;
        unrealizedSol = formatLamportsToSol(knownMarket - position.knownCostBasisLamports);
      } else {
        unrealizedStatus = 'unknown';
        unrealizedSol = null;
      }

      positions.push({
        normalizedMint: position.normalizedMint,
        sourceMint: position.sourceMint,
        symbol: meta?.symbol ?? '',
        name: meta?.name ?? shortAddressLabel(position.normalizedMint),
        tokenDecimals: position.tokenDecimals,
        quantityAtomic: position.quantityAtomic.toString(),
        quantity: formatAtomicAmount(position.quantityAtomic, position.tokenDecimals),
        costBasisStatus: position.costBasisStatus,
        knownCostBasisSol:
          position.costBasisStatus === 'unknown'
            ? null
            : formatLamportsToSol(position.knownCostBasisLamports),
        unknownBasisQuantityAtomic: position.unknownBasisQuantityAtomic.toString(),
        realizedPnlStatus: position.realizedStatus,
        realizedPnlSol:
          position.realizedStatus === 'unknown'
            ? null
            : formatLamportsToSol(position.realizedKnownLamports),
        marketValueSol:
          marketValueLamports === null ? null : formatLamportsToSol(marketValueLamports),
        unrealizedPnlStatus: unrealizedStatus,
        unrealizedPnlSol: unrealizedSol,
        priceStatus,
        priceObservedAt,
      });
    }

    const activeJob = await findActiveJob(portfolio.id);
    return LivePositionsPageSchema.parse({
      mode: 'live',
      walletAddress: portfolio.walletAddress,
      syncState: jobSyncState(activeJob) ?? portfolio.syncState,
      lastSyncedAt: portfolio.lastSyncedAt?.toISOString() ?? null,
      positions,
      nextCursor: hasMore ? encodeMintCursor(page.at(-1)!.normalizedMint) : null,
    });
  }

  async function listLiveHistory(
    userId: string,
    options: { limit: number; cursor?: string; assetMint?: string },
  ) {
    const portfolio = await ensureLivePortfolio(userId);
    const conditions = [
      eq(portfolioLedgerEntries.portfolioId, portfolio.id),
      eq(portfolioLedgerEntries.sourceKind, 'live_chain'),
    ];
    if (options.assetMint) {
      conditions.push(eq(portfolioLedgerEntries.normalizedMint, options.assetMint));
    }
    if (options.cursor) {
      const mark = decodeHistoryCursor(options.cursor);
      const cursorCondition = or(
        lt(portfolioLedgerEntries.occurredAt, mark.occurredAt),
        and(
          eq(portfolioLedgerEntries.occurredAt, mark.occurredAt),
          lt(portfolioLedgerEntries.id, mark.id),
        ),
      );
      if (cursorCondition) conditions.push(cursorCondition);
    }

    const rows = await db
      .select()
      .from(portfolioLedgerEntries)
      .where(and(...conditions))
      .orderBy(desc(portfolioLedgerEntries.occurredAt), desc(portfolioLedgerEntries.id))
      .limit(options.limit + 1);
    const hasMore = rows.length > options.limit;
    const pageRows = hasMore ? rows.slice(0, options.limit) : rows;

    const activity: LiveActivityItem[] = pageRows.map((row) => ({
      id: row.id,
      activityType: row.activityType as LiveActivityItem['activityType'],
      normalizedMint: row.normalizedMint,
      sourceMint: row.sourceMint,
      tokenDecimals: row.tokenDecimals,
      quantityDeltaAtomic: row.quantityDeltaAtomic,
      valueSolLamports: row.valueSolLamports,
      swapFeeLamports: row.swapFeeLamports,
      timestamp: row.occurredAt.toISOString(),
      basisStatus:
        row.normalizedMint === SOL_MINT
          ? 'not_applicable'
          : row.valueSolLamports !== null &&
              (row.activityType === 'buy' || row.activityType === 'sell')
            ? 'known'
            : 'unknown',
    }));

    return LiveHistoryPageSchema.parse({
      activity,
      nextCursor: hasMore ? encodeHistoryCursor(pageRows.at(-1)!) : null,
    });
  }

  /** `DELETE /api/portfolios/live` — idempotent whole-portfolio removal. */
  async function deleteLivePortfolio(userId: string): Promise<void> {
    await db.transaction(async (tx) => {
      const [portfolio] = await tx
        .select({ id: portfolios.id })
        .from(portfolios)
        .where(and(eq(portfolios.ownerUserId, userId), eq(portfolios.mode, 'live')))
        .limit(1);
      if (!portfolio) return;
      await tx.insert(portfolioAuditEvents).values({
        ownerUserId: userId,
        portfolioId: portfolio.id,
        eventType: 'portfolio_deleted',
      });
      // Entries and jobs cascade; the audit row survives with a null
      // portfolio reference for its 90-day retention (spec 0006).
      await tx.delete(portfolios).where(eq(portfolios.id, portfolio.id));
    });
  }

  return { setWallet, requestSync, getLivePositions, listLiveHistory, deleteLivePortfolio };
}

export type LiveService = ReturnType<typeof createLiveService>;

function encodeMintCursor(mint: string): string {
  return Buffer.from(JSON.stringify({ mint }), 'utf8').toString('base64url');
}

function decodeMintCursor(cursor: string): string {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      mint?: unknown;
    };
    if (typeof value.mint !== 'string' || value.mint.length === 0 || value.mint.length > 128) {
      throw new Error('bad cursor');
    }
    return value.mint;
  } catch {
    throw new LiveServiceError(400, 'INVALID_CURSOR', 'The positions page cursor is invalid.');
  }
}

function encodeHistoryCursor(row: { occurredAt: Date; id: string }): string {
  return Buffer.from(
    JSON.stringify({ occurredAt: row.occurredAt.toISOString(), id: row.id }),
    'utf8',
  ).toString('base64url');
}

function decodeHistoryCursor(cursor: string): { occurredAt: Date; id: string } {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      occurredAt?: unknown;
      id?: unknown;
    };
    const occurredAt =
      typeof value.occurredAt === 'string' ? new Date(value.occurredAt) : null;
    if (!occurredAt || !Number.isFinite(occurredAt.getTime())) throw new Error('bad cursor');
    if (typeof value.id !== 'string' || !UUID_PATTERN.test(value.id)) throw new Error('bad cursor');
    return { occurredAt, id: value.id };
  } catch {
    throw new LiveServiceError(400, 'INVALID_CURSOR', 'The history page cursor is invalid.');
  }
}
