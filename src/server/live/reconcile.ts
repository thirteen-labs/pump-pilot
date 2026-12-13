import { asc, eq } from 'drizzle-orm';

import type { MarketDatabase } from '../database/client';
import { liveOrders } from '../database/schema';
import { safeErrorMessage } from '../logging';
import type { RpcSignatureStatus } from '../market/solana-rpc';

/**
 * Assisted live order reconciliation (spec 0021). The client records the
 * signature after the wallet sends; this worker polls submitted orders
 * against `getSignatureStatuses` until each reaches a terminal state.
 * Logs never contain signatures or wallet addresses.
 */

export type LiveOrderStatus = 'submitted' | 'confirmed' | 'failed' | 'unknown';

export const LIVE_ORDER_UNKNOWN_AFTER_MS = 24 * 60 * 60 * 1000;

export interface LiveReconcileRpc {
  getSignatureStatus(signature: string): Promise<RpcSignatureStatus | null>;
}

type RpcStatusLike = Pick<RpcSignatureStatus, 'err' | 'confirmationStatus'> | null;

/**
 * Pure status transition. Terminal states never move. An RPC error means
 * the transaction failed on chain. Confirmed or finalized means it
 * landed. A signature the RPC has never seen after a full day is
 * reported unknown rather than fabricated.
 */
export function nextLiveOrderStatus(input: {
  current: LiveOrderStatus;
  rpcStatus: RpcStatusLike;
  submittedAt: Date;
  now: Date;
}): LiveOrderStatus {
  if (input.current !== 'submitted') return input.current;
  if (input.rpcStatus?.err != null) return 'failed';
  if (
    input.rpcStatus?.confirmationStatus === 'confirmed' ||
    input.rpcStatus?.confirmationStatus === 'finalized'
  ) {
    return 'confirmed';
  }
  if (
    !input.rpcStatus &&
    input.now.getTime() - input.submittedAt.getTime() > LIVE_ORDER_UNKNOWN_AFTER_MS
  ) {
    return 'unknown';
  }
  return 'submitted';
}

const POLL_MS = 15_000;
const BATCH_SIZE = 25;
const ERROR_MESSAGE_MAX_LENGTH = 500;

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
 * One poll loop over submitted live orders. Mirrors the live sync worker
 * shape: injected RPC surface, structured logs, abort-aware shutdown.
 */
export async function runLiveReconcileWorker(
  rpc: LiveReconcileRpc,
  db: MarketDatabase,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    try {
      const worked = await reconcileBatch(rpc, db);
      if (!worked) await delay(POLL_MS, signal);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'live.reconcile.loop_failed',
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: safeErrorMessage(error),
        }),
      );
      await delay(POLL_MS, signal);
    }
  }
}

async function reconcileBatch(rpc: LiveReconcileRpc, db: MarketDatabase): Promise<boolean> {
  const rows = await db
    .select()
    .from(liveOrders)
    .where(eq(liveOrders.status, 'submitted'))
    .orderBy(asc(liveOrders.createdAt))
    .limit(BATCH_SIZE);
  if (rows.length === 0) return false;

  const now = new Date();
  for (const row of rows) {
    let rpcStatus: RpcSignatureStatus | null;
    try {
      rpcStatus = await rpc.getSignatureStatus(row.signature);
    } catch (error) {
      // A transient RPC failure leaves this order untouched for the next
      // tick rather than misreading it as unseen on chain.
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'live.reconcile.status_failed',
          orderId: row.id,
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: safeErrorMessage(error),
        }),
      );
      continue;
    }

    const next = nextLiveOrderStatus({
      current: row.status as LiveOrderStatus,
      rpcStatus,
      submittedAt: row.createdAt,
      now,
    });
    await db
      .update(liveOrders)
      .set({
        status: next,
        slot: rpcStatus?.slot ?? row.slot,
        errorMessage: rpcStatus?.err
          ? JSON.stringify(rpcStatus.err).slice(0, ERROR_MESSAGE_MAX_LENGTH)
          : row.errorMessage,
        lastCheckedAt: now,
        updatedAt: now,
      })
      .where(eq(liveOrders.id, row.id));
  }
  return true;
}
