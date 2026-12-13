import { desc, eq } from 'drizzle-orm';

import type { MarketDatabase } from '../database/client';
import { liveOrders } from '../database/schema';

/**
 * Assisted live order records (spec 0021). The client reports the
 * transaction signature after the wallet sends; the reconcile worker
 * polls its on-chain status here. Recording is idempotent per
 * signature and owner scoped.
 */

export type LiveOrderProvider = 'jupiter' | 'pump';

export class LiveSignatureConflictError extends Error {
  constructor() {
    super('That transaction signature is already recorded for another account.');
    this.name = 'LiveSignatureConflictError';
  }
}

export type LiveOrderRow = typeof liveOrders.$inferSelect;

export type LiveOrderView = {
  id: string;
  provider: string;
  signature: string;
  requestId: string | null;
  status: string;
  errorMessage: string | null;
  slot: number | null;
  createdAt: string;
  updatedAt: string;
};

export function toLiveOrderView(row: LiveOrderRow): LiveOrderView {
  return {
    id: row.id,
    provider: row.provider,
    signature: row.signature,
    requestId: row.requestId,
    status: row.status,
    errorMessage: row.errorMessage,
    slot: row.slot,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function recordLiveOrderSignature(
  db: MarketDatabase,
  input: {
    userId: string;
    provider: LiveOrderProvider;
    signature: string;
    requestId: string | null;
  },
): Promise<LiveOrderRow> {
  const [existing] = await db
    .select()
    .from(liveOrders)
    .where(eq(liveOrders.signature, input.signature))
    .limit(1);
  if (existing) {
    if (existing.ownerUserId !== input.userId) throw new LiveSignatureConflictError();
    return existing;
  }

  const [row] = await db
    .insert(liveOrders)
    .values({
      ownerUserId: input.userId,
      provider: input.provider,
      signature: input.signature,
      requestId: input.requestId,
    })
    .onConflictDoNothing({ target: liveOrders.signature })
    .returning();
  if (row) return row;

  // A concurrent report won the insert; re-read and apply the same rules.
  const [again] = await db
    .select()
    .from(liveOrders)
    .where(eq(liveOrders.signature, input.signature))
    .limit(1);
  if (!again || again.ownerUserId !== input.userId) throw new LiveSignatureConflictError();
  return again;
}

export async function listLiveOrders(
  db: MarketDatabase,
  userId: string,
  limit: number,
): Promise<LiveOrderRow[]> {
  return db
    .select()
    .from(liveOrders)
    .where(eq(liveOrders.ownerUserId, userId))
    .orderBy(desc(liveOrders.createdAt), desc(liveOrders.id))
    .limit(limit);
}
