import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';

import {
  runLiveSyncWorker,
  type LiveSyncRpc,
} from '../../src/server/live/worker';
import {
  portfolioJobs,
  trackedWalletMetrics,
  trackedWalletTrades,
  trackedWallets,
} from '../../src/server/database/schema';
import type { WalletChainTransaction } from '../../src/server/market/solana-rpc';
import { createTestUser, deleteTestUser, describeWithDb, openTestDb, type TestDb } from './test-db';

const WALLET = '1111111111111111111111111111111111';
const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const EMPTY_TX: WalletChainTransaction = {
  slot: 1,
  blockTime: 1_700_000_000,
  failed: false,
  accountKeys: [],
  feeLamports: 0n,
  preBalancesLamports: [],
  postBalancesLamports: [],
  preTokenBalances: [],
  postTokenBalances: [],
};

/** A buy: wallet pays 1 SOL, receives 100000 atomic of MINT. */
function buyTx(): WalletChainTransaction {
  return {
    slot: 2,
    blockTime: 1_700_000_100,
    failed: false,
    accountKeys: [WALLET],
    feeLamports: 0n,
    preBalancesLamports: [10_000_000_000n],
    postBalancesLamports: [9_000_000_000n],
    preTokenBalances: [],
    postTokenBalances: [{ mint: MINT, owner: WALLET, amountAtomic: '100000', decimals: 6 }],
  };
}

function signaturesNewestFirst(list: string[]) {
  return list.map((signature) => ({ signature, slot: 1, blockTime: 1_700_000_000 }));
}

function fakeRpc(options: {
  chain: string[]; // newest first
  txFor: (signature: string) => WalletChainTransaction | null;
  fetched?: string[];
  failSignatures?: boolean;
}): LiveSyncRpc {
  return {
    getWalletSignatures: async (_address, before, limit) => {
      if (options.failSignatures) throw new Error('rpc unavailable');
      const start = before === null ? 0 : options.chain.indexOf(before) + 1;
      return signaturesNewestFirst(options.chain.slice(start, start + limit));
    },
    getWalletTransaction: async (signature) => {
      options.fetched?.push(signature);
      return options.txFor(signature);
    },
  };
}

describeWithDb('tracked sync worker (stateful, gated)', () => {
  let handle: TestDb;
  const createdUsers: string[] = [];

  beforeAll(async () => {
    handle = openTestDb();
  });

  afterAll(async () => {
    for (const userId of createdUsers) await deleteTestUser(handle.db, userId);
    await handle.close();
  });

  async function seedWallet(extra: Partial<typeof trackedWallets.$inferInsert> = {}) {
    // One owner per wallet: the owner+address unique index forbids
    // reusing the same test address for a single user.
    const ownerId = await createTestUser(handle.db);
    createdUsers.push(ownerId);
    const [wallet] = await handle.db
      .insert(trackedWallets)
      .values({ ownerUserId: ownerId, walletAddress: WALLET, syncState: 'queued', ...extra })
      .returning();
    await handle.db.insert(trackedWalletMetrics).values({
      trackedWalletId: wallet!.id,
      closedTradeCount: 7,
      computedAt: new Date(),
    });
    return wallet!;
  }

  async function seedJob(
    walletId: string,
    payload: Record<string, unknown>,
    extra: Partial<typeof portfolioJobs.$inferInsert> = {},
  ) {
    const [job] = await handle.db
      .insert(portfolioJobs)
      .values({
        trackedWalletId: walletId,
        jobType: 'live_sync',
        dedupeKey: `tracked:${walletId}:sync`,
        status: 'queued',
        payload,
        ...extra,
      })
      .returning();
    return job!;
  }

  /** Run the worker until `done` holds for the wallet, then abort it. */
  async function runUntil(
    rpc: LiveSyncRpc,
    walletId: string,
    done: (wallet: typeof trackedWallets.$inferSelect) => boolean,
    timeoutMs = 120_000,
  ) {
    const controller = new AbortController();
    const running = runLiveSyncWorker(rpc, handle.db, controller.signal);
    const deadline = Date.now() + timeoutMs;
    try {
      for (;;) {
        const [wallet] = await handle.db
          .select()
          .from(trackedWallets)
          .where(eq(trackedWallets.id, walletId));
        if (wallet && done(wallet)) break;
        if (Date.now() > deadline) throw new Error('worker run timed out');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } finally {
      controller.abort();
      await running;
    }
  }

  it('skips a poison signature, marks history incomplete, and still completes', async () => {
    const wallet = await seedWallet();
    const chain = ['poison-new', 'poison-mid', 'poison-old'];
    await seedJob(wallet.id, { cursor: null, stopAt: null, headMarker: null, walletAddress: WALLET });
    const rpc = fakeRpc({ chain, txFor: (sig) => (sig === 'poison-mid' ? null : EMPTY_TX) });

    await runUntil(rpc, wallet.id, (w) => w.syncState === 'incomplete');

    const [after] = await handle.db
      .select()
      .from(trackedWallets)
      .where(eq(trackedWallets.id, wallet.id));
    expect(after?.lastResumeCursor).toBe('poison-old');
    const [job] = await handle.db
      .select()
      .from(portfolioJobs)
      .where(eq(portfolioJobs.trackedWalletId, wallet.id));
    expect(job?.status).toBe('completed');
    const [metrics] = await handle.db
      .select()
      .from(trackedWalletMetrics)
      .where(eq(trackedWalletMetrics.trackedWalletId, wallet.id));
    expect(metrics?.historyIncomplete).toBe(true);
  });

  it('chains a capped run with its stop boundary and never re-reads saved history', async () => {
    const wallet = await seedWallet({ lastHeadSignature: 'cap-old-head' });
    const newSigs = Array.from({ length: 2001 }, (_, i) => `cap-new-${2000 - i}`);
    const chain = [...newSigs, 'cap-old-head', 'cap-history-1', 'cap-history-2'];
    const fetched: string[] = [];
    await seedJob(wallet.id, {
      cursor: null,
      stopAt: 'cap-old-head',
      headMarker: null,
      walletAddress: WALLET,
    });
    const rpc = fakeRpc({ chain, txFor: () => EMPTY_TX, fetched });

    await runUntil(rpc, wallet.id, (w) => w.syncState === 'ready', 180_000);

    expect(fetched).toContain('cap-new-0');
    expect(fetched).not.toContain('cap-old-head');
    expect(fetched.some((sig) => sig.startsWith('cap-history'))).toBe(false);
    const jobs = await handle.db
      .select()
      .from(portfolioJobs)
      .where(eq(portfolioJobs.trackedWalletId, wallet.id));
    expect(jobs).toHaveLength(2);
    expect(jobs.every((j) => j.status === 'completed')).toBe(true);
    const [after] = await handle.db
      .select()
      .from(trackedWallets)
      .where(eq(trackedWallets.id, wallet.id));
    expect(after?.lastHeadSignature).toBe('cap-new-2000');
    expect(after?.lastResumeBoundary).toBeNull();
  }, 240_000);

  it('keeps the previous snapshot when a fingerprint conflict fails the job', async () => {
    const wallet = await seedWallet();
    await handle.db.insert(trackedWalletTrades).values({
      trackedWalletId: wallet.id,
      signature: 'conflict-sig',
      entryIndex: 0,
      sourceFingerprint: 'stale-fingerprint',
      normalizedMint: MINT,
      sourceMint: MINT,
      tokenDecimals: 6,
      quantityDeltaAtomic: '100000',
      valueSolLamports: '1000000000',
      activityType: 'buy',
      basisStatus: 'known',
      occurredAt: new Date(1_700_000_100_000),
    });
    await seedJob(wallet.id, { cursor: null, stopAt: null, headMarker: null, walletAddress: WALLET });
    const rpc = fakeRpc({ chain: ['conflict-sig'], txFor: () => buyTx() });

    await runUntil(rpc, wallet.id, (w) => w.syncState === 'failed');

    const [job] = await handle.db
      .select()
      .from(portfolioJobs)
      .where(eq(portfolioJobs.trackedWalletId, wallet.id));
    expect(job?.status).toBe('failed');
    expect(job?.lastErrorCode).toBe('LEDGER_SOURCE_CONFLICT');
    const [metrics] = await handle.db
      .select()
      .from(trackedWalletMetrics)
      .where(eq(trackedWalletMetrics.trackedWalletId, wallet.id));
    expect(metrics?.closedTradeCount).toBe(7);
  });

  it('keeps the previous snapshot when RPC failures exhaust retries', async () => {
    const wallet = await seedWallet();
    await seedJob(
      wallet.id,
      { cursor: null, stopAt: null, headMarker: null, walletAddress: WALLET },
      { attemptCount: 4 },
    );
    const rpc = fakeRpc({ chain: ['snap-1'], txFor: () => EMPTY_TX, failSignatures: true });

    await runUntil(rpc, wallet.id, (w) => w.syncState === 'failed');

    const [metrics] = await handle.db
      .select()
      .from(trackedWalletMetrics)
      .where(eq(trackedWalletMetrics.trackedWalletId, wallet.id));
    expect(metrics?.closedTradeCount).toBe(7);
    const [job] = await handle.db
      .select()
      .from(portfolioJobs)
      .where(and(eq(portfolioJobs.trackedWalletId, wallet.id)));
    expect(job?.status).toBe('failed');
  });
});
