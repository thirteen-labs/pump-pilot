import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { portfolioJobs, trackedWallets } from '../../src/server/database/schema';
import {
  createTrackedService,
  MAX_TRACKED_WALLETS,
  TrackedServiceError,
} from '../../src/server/tracked/service';
import { createTestUser, deleteTestUser, describeWithDb, openTestDb, type TestDb } from './test-db';

const WALLET_A = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WALLET_B = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

describeWithDb('tracked service (stateful, gated)', () => {
  let handle: TestDb;
  let ownerId: string;
  let otherId: string;
  let nowMs: number;
  const createdUsers: string[] = [];

  beforeAll(async () => {
    handle = openTestDb();
    ownerId = await createTestUser(handle.db);
    otherId = await createTestUser(handle.db);
    createdUsers.push(ownerId, otherId);
    nowMs = Date.parse('2026-12-11T12:00:00.000Z');
  });

  afterAll(async () => {
    for (const userId of createdUsers) await deleteTestUser(handle.db, userId);
    await handle.close();
  });

  function service() {
    return createTrackedService({ db: handle.db, now: () => new Date(nowMs) });
  }

  it('adds a wallet once: duplicate add returns the existing entry', async () => {
    const svc = service();
    const first = await svc.addWallet(ownerId, { walletAddress: WALLET_A, label: 'Verify' });
    expect(first.created).toBe(true);
    expect(first.entry.syncState).toBe('queued');

    const second = await svc.addWallet(ownerId, { walletAddress: WALLET_A });
    expect(second.created).toBe(false);
    expect(second.entry.id).toBe(first.entry.id);

    const [job] = await handle.db
      .select()
      .from(portfolioJobs)
      .where(eq(portfolioJobs.trackedWalletId, first.entry.id));
    expect(job?.status).toBe('queued');
    expect(job?.payload).toMatchObject({ cursor: null, stopAt: null, walletAddress: WALLET_A });
  });

  it('rejects invalid addresses and over-long labels with 400', async () => {
    const svc = service();
    await expect(svc.addWallet(ownerId, { walletAddress: 'not-an-address' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_WALLET_ADDRESS',
    });
    await expect(
      svc.addWallet(ownerId, { walletAddress: WALLET_B, label: 'x'.repeat(65) }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_LABEL' });
  });

  it('enforces the 25-wallet cap with 422 on the 26th add', async () => {
    const capOwner = await createTestUser(handle.db);
    createdUsers.push(capOwner);
    await handle.db.insert(trackedWallets).values(
      Array.from({ length: MAX_TRACKED_WALLETS - 1 }, (_, i) => ({
        ownerUserId: capOwner,
        walletAddress: `CapSeed${i}`,
        syncState: 'ready' as const,
      })),
    );
    const svc = service();
    await svc.addWallet(capOwner, { walletAddress: WALLET_A }); // 25th fills the cap
    await expect(svc.addWallet(capOwner, { walletAddress: WALLET_B })).rejects.toMatchObject({
      status: 422,
      code: 'WALLET_LIMIT_REACHED',
    });
  });

  it('orders sync precedence: active job joins, cooldown 429s, then enqueue honours the resume boundary', async () => {
    const svc = service();
    const { entry } = await svc.addWallet(ownerId, { walletAddress: WALLET_B });
    const id = entry.id;

    // Within the cooldown but a job is already active: join it (200).
    nowMs += 10_000;
    const joined = await svc.requestSync(ownerId, id);
    expect(joined.status).toBe(200);
    expect(joined.result.jobId).not.toBeNull();

    // Job finished, still inside the 60s cooldown: 429 with retry hint.
    const [job] = await handle.db
      .select()
      .from(portfolioJobs)
      .where(eq(portfolioJobs.trackedWalletId, id));
    await handle.db
      .update(portfolioJobs)
      .set({ status: 'completed' })
      .where(eq(portfolioJobs.id, job!.id));
    await expect(svc.requestSync(ownerId, id)).rejects.toBeInstanceOf(TrackedServiceError);
    await expect(svc.requestSync(ownerId, id)).rejects.toMatchObject({
      status: 429,
      code: 'SYNC_RATE_LIMITED',
    });

    // Incomplete wallet past the cooldown: resume keeps its boundary.
    await handle.db
      .update(trackedWallets)
      .set({
        syncState: 'incomplete',
        lastResumeCursor: 'resume-cursor',
        lastResumeBoundary: 'boundary-sig',
        lastHeadSignature: 'head-sig',
      })
      .where(eq(trackedWallets.id, id));
    nowMs += 61_000;
    const resumed = await svc.requestSync(ownerId, id);
    expect(resumed.status).toBe(202);
    const [resumeJob] = await handle.db
      .select()
      .from(portfolioJobs)
      .where(and(eq(portfolioJobs.trackedWalletId, id), eq(portfolioJobs.status, 'queued')));
    expect(resumeJob?.payload).toMatchObject({
      cursor: 'resume-cursor',
      stopAt: 'boundary-sig',
      headMarker: 'head-sig',
    });

    // Ready wallet: incremental run starts at the head with no cursor.
    await handle.db
      .update(portfolioJobs)
      .set({ status: 'completed' })
      .where(eq(portfolioJobs.id, resumeJob!.id));
    await handle.db
      .update(trackedWallets)
      .set({ syncState: 'ready', lastResumeCursor: 'stale-cursor' })
      .where(eq(trackedWallets.id, id));
    nowMs += 61_000;
    const incremental = await svc.requestSync(ownerId, id);
    expect(incremental.status).toBe(202);
    const [incJob] = await handle.db
      .select()
      .from(portfolioJobs)
      .where(and(eq(portfolioJobs.trackedWalletId, id), eq(portfolioJobs.status, 'queued')));
    expect(incJob?.payload).toMatchObject({ cursor: null, stopAt: 'head-sig' });
  });

  it('scopes reads and deletes to the owner without leaking existence', async () => {
    const svc = service();
    const { entry } = await svc.addWallet(ownerId, { walletAddress: WALLET_A });
    const id = entry.id;

    await expect(svc.getWallet(otherId, id)).rejects.toMatchObject({
      status: 404,
      code: 'TRACKED_WALLET_NOT_FOUND',
    });
    await expect(svc.requestSync(otherId, id)).rejects.toMatchObject({ status: 404 });

    // Another user's delete is a silent no-op; the owner's entry survives.
    await svc.deleteWallet(otherId, id);
    await expect(svc.getWallet(ownerId, id)).resolves.toMatchObject({ id });

    // Owner delete is idempotent and the entry is gone afterwards.
    await svc.deleteWallet(ownerId, id);
    await svc.deleteWallet(ownerId, id);
    await expect(svc.getWallet(ownerId, id)).rejects.toMatchObject({ status: 404 });
    await expect(svc.deleteWallet(ownerId, 'not-a-uuid')).resolves.toBeUndefined();
  });
});
