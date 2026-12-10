import { and, count, desc, eq, lt, or } from 'drizzle-orm';
import type { MarketToken } from '@/features/market/contracts';
import type { MarketDatabase } from '../database/client';
import { marketEvents, marketTokens, workerCheckpoints } from '../database/schema';
import type { CreatedTokenEvent } from './pump-events';

export const MARKET_WORKER_ID = 'pump-create-events';

export interface MarketRepository {
  getCheckpoint(): Promise<string | null | undefined>;
  initializeCheckpoint(signature: string | null): Promise<void>;
  /** Heartbeat: stamps updatedAt so status can tell a live worker from a stalled one. */
  touchCheckpoint(): Promise<void>;
  commitTransaction(
    signature: string,
    slot: number,
    events: readonly CreatedTokenEvent[],
  ): Promise<void>;
}

export function createMarketRepository(db: MarketDatabase): MarketRepository {
  return {
    async getCheckpoint() {
      const [checkpoint] = await db
        .select({ signature: workerCheckpoints.lastSignature })
        .from(workerCheckpoints)
        .where(eq(workerCheckpoints.workerId, MARKET_WORKER_ID))
        .limit(1);
      return checkpoint?.signature;
    },

    async initializeCheckpoint(signature) {
      await db
        .insert(workerCheckpoints)
        .values({ workerId: MARKET_WORKER_ID, lastSignature: signature })
        .onConflictDoUpdate({
          target: workerCheckpoints.workerId,
          set: { lastSignature: signature, updatedAt: new Date() },
        });
    },

    async touchCheckpoint() {
      await db
        .insert(workerCheckpoints)
        .values({ workerId: MARKET_WORKER_ID, lastSignature: null })
        .onConflictDoUpdate({
          target: workerCheckpoints.workerId,
          set: { updatedAt: new Date() },
        });
    },

    async commitTransaction(signature, slot, events) {
      await db.transaction(async (tx) => {
        for (const event of events) {
          await tx
            .insert(marketTokens)
            .values({
              mint: event.mint,
              bondingCurve: event.bondingCurve,
              name: event.name,
              symbol: event.symbol,
              creator: event.creator,
              metadataUri: event.metadataUri,
              createdAtSeconds: event.createdAtSeconds,
              firstSeenSlot: slot,
            })
            .onConflictDoNothing();

          await tx
            .insert(marketEvents)
            .values({
              signature,
              eventIndex: event.eventIndex,
              mint: event.mint,
              slot,
              eventType: 'token.created',
            })
            .onConflictDoNothing()
            .returning({ mint: marketEvents.mint });
        }

        await tx
          .insert(workerCheckpoints)
          .values({ workerId: MARKET_WORKER_ID, lastSignature: signature })
          .onConflictDoUpdate({
            target: workerCheckpoints.workerId,
            set: { lastSignature: signature, updatedAt: new Date() },
          });
      });
    },
  };
}

export interface TokenCursor {
  firstSeenAt: Date;
  mint: string;
}

export async function listMarketTokens(
  db: MarketDatabase,
  limit: number,
  cursor?: TokenCursor,
): Promise<{ tokens: MarketToken[]; hasMore: boolean }> {
  const conditions = cursor
    ? or(
        lt(marketTokens.firstSeenAt, cursor.firstSeenAt),
        and(
          eq(marketTokens.firstSeenAt, cursor.firstSeenAt),
          lt(marketTokens.mint, cursor.mint),
        ),
      )
    : undefined;

  const rows = await db
    .select()
    .from(marketTokens)
    .where(conditions)
    .orderBy(desc(marketTokens.firstSeenAt), desc(marketTokens.mint))
    .limit(limit + 1);

  return {
    hasMore: rows.length > limit,
    tokens: rows.slice(0, limit).map(toMarketToken),
  };
}

type MarketTokenRow = typeof marketTokens.$inferSelect;

function toMarketToken(token: MarketTokenRow): MarketToken {
  return {
    mint: token.mint,
    bondingCurve: token.bondingCurve,
    name: token.name,
    symbol: token.symbol,
    creator: token.creator,
    metadataUri: token.metadataUri,
    createdAtSeconds: token.createdAtSeconds,
    firstSeenAt: token.firstSeenAt.toISOString(),
    firstSeenSlot: token.firstSeenSlot,
  };
}

/**
 * Newest discovered tokens by one creator (feature #10 slice: creator
 * history over the discovered set only — see spec 0016).
 */
export async function listMarketTokensByCreator(
  db: MarketDatabase,
  creator: string,
  limit: number,
): Promise<MarketToken[]> {
  const rows = await db
    .select()
    .from(marketTokens)
    .where(eq(marketTokens.creator, creator))
    .orderBy(desc(marketTokens.firstSeenAt), desc(marketTokens.mint))
    .limit(limit);
  return rows.map(toMarketToken);
}

/** Exact discovered-token count for one creator (backs the signals count). */
export async function countMarketTokensByCreator(
  db: MarketDatabase,
  creator: string,
): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(marketTokens)
    .where(eq(marketTokens.creator, creator));
  return row?.value ?? 0;
}

export async function getMarketToken(
  db: MarketDatabase,
  mint: string,
): Promise<MarketToken | null> {
  const [token] = await db
    .select()
    .from(marketTokens)
    .where(eq(marketTokens.mint, mint))
    .limit(1);

  if (!token) return null;
  return toMarketToken(token);
}
