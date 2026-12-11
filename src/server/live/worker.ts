import { createHash } from 'node:crypto';

import { and, asc, eq, inArray, lt, lte, or } from 'drizzle-orm';
import { z } from 'zod';

import type { MarketDatabase } from '../database/client';
import {
  portfolioJobs,
  portfolioLedgerEntries,
  portfolios,
  trackedWalletMetrics,
  trackedWalletTrades,
  trackedWallets,
} from '../database/schema';
import { SOL_MINT } from '../paper/ledger';
import { deriveTrackedMetrics } from '../tracked/derive';
import { safeErrorMessage } from '../logging';
import { SolanaRpcError, type WalletChainTransaction, type WalletSignatureInfo } from '../market/solana-rpc';
import { decodeWalletTransaction, type LiveMovement } from './decoder';

/**
 * Durable Live sync worker (spec 0006 step 5). Claims `live_sync` jobs
 * with a 60-second lease, walks finalized wallet signatures newest
 * first, commits each transaction's movements plus the resume cursor
 * atomically, and retries transient failures with 5/10/20/40s backoff
 * up to five attempts. Logs never contain wallet addresses.
 */

export interface LiveSyncRpc {
  getWalletSignatures(
    address: string,
    before: string | null,
    limit: number,
  ): Promise<WalletSignatureInfo[]>;
  getWalletTransaction(signature: string): Promise<WalletChainTransaction | null>;
}

const PAGE_SIZE = 1_000;
const MAX_SIGNATURES_PER_RUN = 2_000;
const LEASE_MS = 60_000;
const IDLE_POLL_MS = 2_000;
const BACKOFF_MS = [5_000, 10_000, 20_000, 40_000];

class SupersededJobError extends Error {}
class LedgerConflictError extends Error {}

const jobPayloadSchema = z.object({
  cursor: z.string().nullable(),
  stopAt: z.string().nullable().optional(),
  headMarker: z.string().nullable().optional(),
  walletAddress: z.string().min(32).max(44),
});
function movementFingerprint(signature: string, movement: LiveMovement, entryIndex: number): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        signature,
        entryIndex,
        movement.activityType,
        movement.normalizedMint,
        movement.sourceMint,
        movement.tokenDecimals,
        movement.quantityDeltaAtomic,
        movement.valueSolLamports,
        movement.occurredAt.toISOString(),
      ]),
    )
    .digest('hex');
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * One poll loop over the jobs table. Mirrors the market worker shape:
 * injected RPC surface, structured logs, abort-aware shutdown.
 */
export async function runLiveSyncWorker(
  rpc: LiveSyncRpc,
  db: MarketDatabase,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    try {
      const claimed = await claimJob(db);
      if (!claimed) {
        await delay(IDLE_POLL_MS, signal);
        continue;
      }
      await processJob(rpc, db, claimed, signal);
    } catch (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'live.sync.loop_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: safeErrorMessage(error),
      }));
      await delay(IDLE_POLL_MS, signal);
    }
  }
}

type ClaimedJob = typeof portfolioJobs.$inferSelect;

async function claimJob(db: MarketDatabase): Promise<ClaimedJob | null> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [candidate] = await tx
      .select()
      .from(portfolioJobs)
      .where(
        or(
          and(
            inArray(portfolioJobs.status, ['queued', 'retry_wait']),
            lte(portfolioJobs.availableAt, now),
          ),
          and(eq(portfolioJobs.status, 'running'), lt(portfolioJobs.leaseUntil, now)),
        ),
      )
      .orderBy(asc(portfolioJobs.createdAt))
      .limit(1)
      .for('update', { skipLocked: true });
    if (!candidate) return null;

    const [claimed] = await tx
      .update(portfolioJobs)
      .set({
        status: 'running',
        attemptCount: candidate.attemptCount + 1,
        leaseUntil: new Date(now.getTime() + LEASE_MS),
        updatedAt: now,
      })
      .where(eq(portfolioJobs.id, candidate.id))
      .returning();
    if (!claimed) return null;

    if (claimed.portfolioId) {
      await tx
        .update(portfolios)
        .set({ syncState: 'running' })
        .where(
          and(
            eq(portfolios.id, claimed.portfolioId),
            eq(portfolios.lifecycleState, 'active'),
          ),
        );
    } else if (claimed.trackedWalletId) {
      await tx
        .update(trackedWallets)
        .set({ syncState: 'running', updatedAt: now })
        .where(eq(trackedWallets.id, claimed.trackedWalletId));
    }
    return claimed;
  });
}

async function processJob(
  rpc: LiveSyncRpc,
  db: MarketDatabase,
  job: ClaimedJob,
  signal: AbortSignal,
): Promise<void> {
  const payload = jobPayloadSchema.safeParse(job.payload ?? {});
  if (!payload.success) {
    await finishJob(db, job, 'failed', 'INVALID_JOB_PAYLOAD');
    return;
  }
  const { walletAddress } = payload.data;

  const trackedWalletId = job.trackedWalletId;
  if (trackedWalletId) {
    await processTrackedJob(rpc, db, { ...job, trackedWalletId }, payload.data, signal);
    return;
  }
  const portfolioId = job.portfolioId;
  if (!portfolioId) {
    await finishJob(db, job, 'failed', 'INVALID_JOB_PAYLOAD');
    return;
  }

  const [portfolio] = await db
    .select()
    .from(portfolios)
    .where(eq(portfolios.id, portfolioId))
    .limit(1);
  if (!portfolio || portfolio.walletAddress !== walletAddress) {
    // Portfolio deleted or wallet changed under this job: silently done.
    await db
      .update(portfolioJobs)
      .set({ status: 'completed', leaseUntil: null, updatedAt: new Date() })
      .where(eq(portfolioJobs.id, job.id));
    return;
  }

  const stopAt = payload.data.cursor === null ? (payload.data.stopAt ?? null) : null;
  let headToRestore = payload.data.headMarker ?? null;
  let cursor: string | null = payload.data.cursor;
  let processed = 0;
  let exhausted = false;
  let incomplete = false;

  try {
    pages: while (processed < MAX_SIGNATURES_PER_RUN) {
      if (signal.aborted) throw new SupersededJobError('aborted');
      const signatures = await rpc.getWalletSignatures(walletAddress, cursor, PAGE_SIZE);
      if (signatures.length === 0) {
        exhausted = true;
        break;
      }
      if (headToRestore === null && cursor === null) {
        headToRestore = signatures[0]!.signature;
      }
      for (const info of signatures) {
        if (stopAt !== null && info.signature === stopAt) {
          exhausted = true;
          break pages;
        }
        if (processed >= MAX_SIGNATURES_PER_RUN) {
          incomplete = true;
          break pages;
        }
        const tx = await rpc.getWalletTransaction(info.signature);
        if (!tx) {
          incomplete = true;
          break pages;
        }
        const movements = decodeWalletTransaction(tx, walletAddress);
        if (movements === null) {
          incomplete = true;
          break pages;
        }
        await commitTransaction(db, job, walletAddress, info.signature, movements);
        cursor = info.signature;
        processed += 1;
        if (processed % 100 === 0) {
          await db
            .update(portfolioJobs)
            .set({ leaseUntil: new Date(Date.now() + LEASE_MS), updatedAt: new Date() })
            .where(eq(portfolioJobs.id, job.id));
        }
      }
      if (signatures.length < PAGE_SIZE) {
        exhausted = true;
        break;
      }
    }
    if (!exhausted && processed >= MAX_SIGNATURES_PER_RUN) incomplete = true;

    const finishedAt = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(portfolioJobs)
        .set({ status: 'completed', leaseUntil: null, updatedAt: finishedAt })
        .where(eq(portfolioJobs.id, job.id));
      await tx
        .update(portfolios)
        .set({
          syncState: incomplete ? 'incomplete' : 'ready',
          lastSyncedAt: finishedAt,
          // Persist the run's head marker so the next incremental sync
          // stops there — but only once at least one signature from
          // this run committed; an unprocessed head would be skipped.
          ...(headToRestore !== null && (!incomplete || processed > 0)
            ? { lastHeadSignature: headToRestore }
            : {}),
        })
        .where(eq(portfolios.id, portfolioId));
    });
    console.info(JSON.stringify({
      level: 'info',
      event: incomplete ? 'live.sync.incomplete' : 'live.sync.ready',
      jobId: job.id,
      signaturesProcessed: processed,
    }));
  } catch (error) {
    if (error instanceof SupersededJobError && error.message !== 'aborted') {
      // Wallet changed or portfolio deleted mid-run: this job's work
      // belongs to a superseded target; complete it without touching
      // portfolio state (the current job owns that).
      await db
        .update(portfolioJobs)
        .set({ status: 'completed', leaseUntil: null, updatedAt: new Date() })
        .where(eq(portfolioJobs.id, job.id));
      return;
    }
    if (error instanceof SupersededJobError && error.message === 'aborted') {
      await db
        .update(portfolioJobs)
        .set({ status: 'retry_wait', availableAt: new Date(), leaseUntil: null, updatedAt: new Date() })
        .where(eq(portfolioJobs.id, job.id));
      await db
        .update(portfolios)
        .set({ syncState: 'queued' })
        .where(eq(portfolios.id, portfolioId));
      return;
    }
    if (error instanceof LedgerConflictError) {
      await finishJob(db, job, 'failed', 'LEDGER_SOURCE_CONFLICT');
      console.error(JSON.stringify({
        level: 'error',
        event: 'live.sync.conflict',
        jobId: job.id,
      }));
      return;
    }
    await handleFailure(db, job, error);
  }
}

type TrackedPayload = { cursor: string | null; stopAt?: string | null; headMarker?: string | null; walletAddress: string };

async function processTrackedJob(
  rpc: LiveSyncRpc,
  db: MarketDatabase,
  job: ClaimedJob & { trackedWalletId: string },
  payload: TrackedPayload,
  signal: AbortSignal,
): Promise<void> {
  const { walletAddress } = payload;
  const trackedWalletId = job.trackedWalletId;
  const [wallet] = await db
    .select()
    .from(trackedWallets)
    .where(eq(trackedWallets.id, trackedWalletId))
    .limit(1);
  if (!wallet || wallet.walletAddress !== walletAddress) {
    await db
      .update(portfolioJobs)
      .set({ status: 'completed', leaseUntil: null, updatedAt: new Date() })
      .where(eq(portfolioJobs.id, job.id));
    return;
  }

  // Honor the stop boundary whenever a payload carries one, even with a
  // non-null cursor: chained continuations and manual resumes of an
  // incremental run must stop at the previous head instead of re-reading
  // the whole already-saved history (spec 0020 AC-2, review major).
  const stopAt = payload.stopAt ?? null;
  let headToRestore = payload.headMarker ?? null;
  let cursor: string | null = payload.cursor;
  let processed = 0;
  let exhausted = false;
  let permanentGap = false;
  let capped = false;

  try {
    pages: while (processed < MAX_SIGNATURES_PER_RUN) {
      if (signal.aborted) throw new SupersededJobError('aborted');
      const signatures = await rpc.getWalletSignatures(walletAddress, cursor, PAGE_SIZE);
      if (signatures.length === 0) {
        exhausted = true;
        break;
      }
      if (headToRestore === null && cursor === null) {
        headToRestore = signatures[0]!.signature;
      }
      for (const info of signatures) {
        if (stopAt !== null && info.signature === stopAt) {
          exhausted = true;
          break pages;
        }
        if (processed >= MAX_SIGNATURES_PER_RUN) {
          capped = true;
          break pages;
        }
        const tx = await rpc.getWalletTransaction(info.signature);
        const movements = tx ? decodeWalletTransaction(tx, walletAddress) : null;
        if (!tx || movements === null) {
          // Poison signature: skip it, advance the cursor past it, and
          // mark the run (and the snapshot) incomplete. One bad
          // signature must never block a wallet forever (spec 0020 AC-2).
          permanentGap = true;
          await commitTrackedTransaction(db, job, walletAddress, info.signature, []);
          cursor = info.signature;
          processed += 1;
          if (processed % 100 === 0) {
            await db
              .update(portfolioJobs)
              .set({ leaseUntil: new Date(Date.now() + LEASE_MS), updatedAt: new Date() })
              .where(eq(portfolioJobs.id, job.id));
          }
          continue;
        }
        await commitTrackedTransaction(db, job, walletAddress, info.signature, movements);
        cursor = info.signature;
        processed += 1;
        if (processed % 100 === 0) {
          await db
            .update(portfolioJobs)
            .set({ leaseUntil: new Date(Date.now() + LEASE_MS), updatedAt: new Date() })
            .where(eq(portfolioJobs.id, job.id));
        }
      }
      if (signatures.length < PAGE_SIZE) {
        exhausted = true;
        break;
      }
    }
    if (!exhausted && processed >= MAX_SIGNATURES_PER_RUN) capped = true;
    const incompleteRun = permanentGap || capped || !exhausted;

    const finishedAt = new Date();
    await db.transaction(async (tx) => {
      const trades = await tx
        .select()
        .from(trackedWalletTrades)
        .where(eq(trackedWalletTrades.trackedWalletId, trackedWalletId))
        .orderBy(trackedWalletTrades.occurredAt, trackedWalletTrades.signature, trackedWalletTrades.entryIndex);
      const [existingMetrics] = await tx
        .select()
        .from(trackedWalletMetrics)
        .where(eq(trackedWalletMetrics.trackedWalletId, trackedWalletId))
        .limit(1);
      const historyIncomplete = permanentGap || (existingMetrics?.historyIncomplete ?? false);
      const derived = deriveTrackedMetrics(
        trades.map((t) => ({
          signature: t.signature,
          entryIndex: t.entryIndex,
          activityType: t.activityType,
          normalizedMint: t.normalizedMint,
          tokenDecimals: t.tokenDecimals,
          quantityDeltaAtomic: t.quantityDeltaAtomic,
          valueSolLamports: t.valueSolLamports,
          swapFeeLamports: t.swapFeeLamports,
          occurredAt: t.occurredAt,
        })),
        { syncState: incompleteRun ? 'incomplete' : 'ready', historyIncomplete },
      );

      await tx
        .update(portfolioJobs)
        .set({ status: 'completed', leaseUntil: null, updatedAt: finishedAt })
        .where(eq(portfolioJobs.id, job.id));

      const metricsValues = {
        closedTradeCount: derived.closedTradeCount,
        totalTradeCount: derived.totalTradeCount,
        winCount: derived.winCount,
        lossCount: derived.lossCount,
        realizedKnownLamports: derived.realizedKnownLamports?.toString() ?? null,
        basisStatus: derived.basisStatus,
        averageHoldSeconds: derived.averageHoldSeconds,
        firstTradeAt: derived.firstTradeAt,
        lastTradeAt: derived.lastTradeAt,
        lastActiveAt: derived.lastActiveAt,
        eligible: derived.eligible,
        historyIncomplete: derived.historyIncomplete,
        computedAt: finishedAt,
      };
      await tx
        .insert(trackedWalletMetrics)
        .values({ trackedWalletId, ...metricsValues })
        .onConflictDoUpdate({ target: trackedWalletMetrics.trackedWalletId, set: metricsValues });

      const storedBasis = new Map(trades.map((t) => [`${t.signature}#${t.entryIndex}`, t.basisStatus]));
      for (const entryBasis of derived.perEntryBasis) {
        const key = `${entryBasis.signature}#${entryBasis.entryIndex}`;
        if (storedBasis.get(key) === entryBasis.basisStatus) continue;
        await tx
          .update(trackedWalletTrades)
          .set({ basisStatus: entryBasis.basisStatus })
          .where(
            and(
              eq(trackedWalletTrades.trackedWalletId, trackedWalletId),
              eq(trackedWalletTrades.signature, entryBasis.signature),
              eq(trackedWalletTrades.entryIndex, entryBasis.entryIndex),
            ),
          );
      }

      let chained = false;
      if (capped && cursor) {
        const [inserted] = await tx
          .insert(portfolioJobs)
          .values({
            trackedWalletId,
            jobType: 'live_sync',
            dedupeKey: `tracked:${trackedWalletId}:sync`,
            status: 'queued',
            payload: { cursor, stopAt, headMarker: headToRestore, walletAddress },
            availableAt: finishedAt,
          })
          .onConflictDoNothing()
          .returning({ id: portfolioJobs.id });
        chained = Boolean(inserted);
      }

      await tx
        .update(trackedWallets)
        .set({
          syncState: chained ? 'queued' : incompleteRun || historyIncomplete ? 'incomplete' : 'ready',
          lastSyncedAt: finishedAt,
          lastResumeCursor: cursor,
          lastResumeBoundary: incompleteRun ? stopAt : null,
          updatedAt: finishedAt,
          ...(headToRestore !== null && (!incompleteRun || processed > 0)
            ? { lastHeadSignature: headToRestore }
            : {}),
        })
        .where(eq(trackedWallets.id, trackedWalletId));
    });
    console.info(JSON.stringify({
      level: 'info',
      event: capped ? 'tracked.sync.continuation' : incompleteRun ? 'tracked.sync.incomplete' : 'tracked.sync.ready',
      jobId: job.id,
      signaturesProcessed: processed,
    }));
  } catch (error) {
    if (error instanceof SupersededJobError && error.message !== 'aborted') {
      await db
        .update(portfolioJobs)
        .set({ status: 'completed', leaseUntil: null, updatedAt: new Date() })
        .where(eq(portfolioJobs.id, job.id));
      return;
    }
    if (error instanceof SupersededJobError && error.message === 'aborted') {
      await db
        .update(portfolioJobs)
        .set({ status: 'retry_wait', availableAt: new Date(), leaseUntil: null, updatedAt: new Date() })
        .where(eq(portfolioJobs.id, job.id));
      await db
        .update(trackedWallets)
        .set({ syncState: 'queued', updatedAt: new Date() })
        .where(eq(trackedWallets.id, trackedWalletId));
      return;
    }
    if (error instanceof LedgerConflictError) {
      await finishJob(db, job, 'failed', 'LEDGER_SOURCE_CONFLICT');
      console.error(JSON.stringify({ level: 'error', event: 'tracked.sync.conflict', jobId: job.id }));
      return;
    }
    await handleFailure(db, job, error);
  }
}

async function commitTrackedTransaction(
  db: MarketDatabase,
  job: ClaimedJob & { trackedWalletId: string },
  walletAddress: string,
  signature: string,
  movements: LiveMovement[],
): Promise<void> {
  const trackedWalletId = job.trackedWalletId;
  await db.transaction(async (tx) => {
    const [wallet] = await tx
      .select()
      .from(trackedWallets)
      .where(eq(trackedWallets.id, trackedWalletId))
      .limit(1)
      .for('update');
    if (!wallet || wallet.walletAddress !== walletAddress) {
      throw new SupersededJobError('superseded');
    }
    for (const [entryIndex, movement] of movements.entries()) {
      const fingerprint = movementFingerprint(signature, movement, entryIndex);
      // Per-entry basis is written by derivation at job completion
      // (spec 0020 data model), so new trades start unknown. Guessing
      // known for sells with a SOL value would serve wrong basis rows
      // during a running sync or after a failed run keeps old metrics.
      const provisionalBasis =
        movement.normalizedMint === SOL_MINT || movement.activityType === 'network_fee'
          ? 'not_applicable'
          : 'unknown';
      const [inserted] = await tx
        .insert(trackedWalletTrades)
        .values({
          trackedWalletId,
          signature,
          entryIndex,
          sourceFingerprint: fingerprint,
          activityType: movement.activityType,
          normalizedMint: movement.normalizedMint,
          sourceMint: movement.sourceMint,
          tokenDecimals: movement.tokenDecimals,
          quantityDeltaAtomic: movement.quantityDeltaAtomic,
          valueSolLamports: movement.valueSolLamports,
          swapFeeLamports: null,
          basisStatus: provisionalBasis,
          occurredAt: movement.occurredAt,
        })
        .onConflictDoNothing({
          target: [
            trackedWalletTrades.trackedWalletId,
            trackedWalletTrades.signature,
            trackedWalletTrades.entryIndex,
          ],
        })
        .returning({ id: trackedWalletTrades.id });
      if (inserted) continue;
      const [existing] = await tx
        .select({ sourceFingerprint: trackedWalletTrades.sourceFingerprint })
        .from(trackedWalletTrades)
        .where(
          and(
            eq(trackedWalletTrades.trackedWalletId, trackedWalletId),
            eq(trackedWalletTrades.signature, signature),
            eq(trackedWalletTrades.entryIndex, entryIndex),
          ),
        )
        .limit(1);
      if (!existing || existing.sourceFingerprint !== fingerprint) {
        throw new LedgerConflictError('tracked trade source conflict');
      }
    }
    await tx
      .update(trackedWallets)
      .set({ lastResumeCursor: signature, updatedAt: new Date() })
      .where(eq(trackedWallets.id, trackedWalletId));
  });
}

async function commitTransaction(
  db: MarketDatabase,
  job: ClaimedJob,
  walletAddress: string,
  signature: string,
  movements: LiveMovement[],
): Promise<void> {
  const portfolioId = job.portfolioId;
  if (!portfolioId) throw new SupersededJobError('superseded');
  await db.transaction(async (tx) => {
    const [portfolio] = await tx
      .select()
      .from(portfolios)
      .where(eq(portfolios.id, portfolioId))
      .limit(1)
      .for('update');
    if (
      !portfolio ||
      portfolio.walletAddress !== walletAddress ||
      portfolio.lifecycleState !== 'active'
    ) {
      throw new SupersededJobError('superseded');
    }

    for (const [entryIndex, movement] of movements.entries()) {
      const fingerprint = movementFingerprint(signature, movement, entryIndex);
      const [inserted] = await tx
        .insert(portfolioLedgerEntries)
        .values({
          portfolioId,
          sourceKind: 'live_chain',
          sourceKey: signature,
          entryIndex,
          sourceFingerprint: fingerprint,
          activityType: movement.activityType,
          normalizedMint: movement.normalizedMint,
          sourceMint: movement.sourceMint,
          tokenDecimals: movement.tokenDecimals,
          quantityDeltaAtomic: movement.quantityDeltaAtomic,
          valueSolLamports: movement.valueSolLamports,
          swapFeeLamports: null,
          occurredAt: movement.occurredAt,
        })
        .onConflictDoNothing({
          target: [
            portfolioLedgerEntries.portfolioId,
            portfolioLedgerEntries.sourceKind,
            portfolioLedgerEntries.sourceKey,
            portfolioLedgerEntries.entryIndex,
          ],
        })
        .returning({ id: portfolioLedgerEntries.id });
      if (inserted) continue;

      const [existing] = await tx
        .select({ sourceFingerprint: portfolioLedgerEntries.sourceFingerprint })
        .from(portfolioLedgerEntries)
        .where(
          and(
            eq(portfolioLedgerEntries.portfolioId, portfolioId),
            eq(portfolioLedgerEntries.sourceKind, 'live_chain'),
            eq(portfolioLedgerEntries.sourceKey, signature),
            eq(portfolioLedgerEntries.entryIndex, entryIndex),
          ),
        )
        .limit(1);
      if (!existing || existing.sourceFingerprint !== fingerprint) {
        throw new LedgerConflictError('ledger source conflict');
      }
    }

    // Resume cursor advances in the same transaction as the entries:
    // a crash replays at most this one transaction, idempotently.
    await tx
      .update(portfolios)
      .set({ lastResumeCursor: signature })
      .where(eq(portfolios.id, portfolioId));
  });
}

async function handleFailure(db: MarketDatabase, job: ClaimedJob, error: unknown): Promise<void> {
  const code = error instanceof SolanaRpcError ? 'RPC_UNAVAILABLE' : 'SYNC_FAILED';
  const attempts = job.attemptCount;
  const now = new Date();
  if (attempts >= 5) {
    await finishJob(db, job, 'failed', code);
  } else {
    await db.transaction(async (tx) => {
      await tx
        .update(portfolioJobs)
        .set({
          status: 'retry_wait',
          availableAt: new Date(now.getTime() + BACKOFF_MS[attempts - 1]!),
          leaseUntil: null,
          lastErrorCode: code,
          updatedAt: now,
        })
        .where(eq(portfolioJobs.id, job.id));
      if (job.portfolioId) {
        await tx
          .update(portfolios)
          .set({ syncState: 'queued' })
          .where(eq(portfolios.id, job.portfolioId));
      } else if (job.trackedWalletId) {
        await tx
          .update(trackedWallets)
          .set({ syncState: 'queued', updatedAt: now })
          .where(eq(trackedWallets.id, job.trackedWalletId));
      }
    });
  }
  console.error(JSON.stringify({
    level: 'error',
    event: 'live.sync.attempt_failed',
    jobId: job.id,
    attempt: attempts,
    errorCode: code,
    errorMessage: safeErrorMessage(error),
  }));
}

async function finishJob(
  db: MarketDatabase,
  job: ClaimedJob,
  status: 'failed',
  errorCode: string,
): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(portfolioJobs)
      .set({ status, leaseUntil: null, lastErrorCode: errorCode, updatedAt: now })
      .where(eq(portfolioJobs.id, job.id));
    if (job.portfolioId) {
      await tx
        .update(portfolios)
        .set({ syncState: status === 'failed' ? 'failed' : 'ready' })
        .where(eq(portfolios.id, job.portfolioId));
    } else if (job.trackedWalletId) {
      await tx
        .update(trackedWallets)
        .set({ syncState: 'failed', updatedAt: now })
        .where(eq(trackedWallets.id, job.trackedWalletId));
    }
  });
}
