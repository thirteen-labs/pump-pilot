import { describe, expect, it, vi } from 'vitest';
import type { MarketRepository } from '../../src/server/market/repository';
import {
  pollMarketOnce,
  type MarketRpc,
} from '../../src/server/market/worker';

function createRepository(initialCheckpoint: string | null | undefined) {
  let checkpoint = initialCheckpoint;
  const commits: string[] = [];
  const repository: MarketRepository = {
    getCheckpoint: async () => checkpoint,
    initializeCheckpoint: async (signature) => {
      checkpoint = signature;
    },
    commitTransaction: async (signature) => {
      commits.push(signature);
      checkpoint = signature;
    },
  };
  return { repository, commits, getCheckpoint: () => checkpoint };
}

describe('pollMarketOnce', () => {
  it('initializes at the current chain head without replaying old history', async () => {
    const { repository, commits, getCheckpoint } = createRepository(undefined);
    const rpc: MarketRpc = {
      getLatestSignature: async () => ({ signature: 'head', slot: 1 }),
      getSignaturesBefore: vi.fn(),
      getTransaction: vi.fn(),
    };

    await expect(pollMarketOnce(rpc, repository)).resolves.toEqual({
      initialized: true,
      transactionsProcessed: 0,
      tokensDiscovered: 0,
    });
    expect(getCheckpoint()).toBe('head');
    expect(commits).toEqual([]);
    expect(rpc.getSignaturesBefore).not.toHaveBeenCalled();
  });

  it('replays new signatures oldest first and commits each checkpoint after processing', async () => {
    const { repository, commits } = createRepository('old');
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'newest', slot: 3 },
        { signature: 'middle', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async (signature) => ({
        slot: signature === 'middle' ? 2 : 3,
        failed: false,
        logs: [],
      }),
    };

    const result = await pollMarketOnce(rpc, {
      ...repository,
      commitTransaction: async (signature, slot, events) => {
        commits.push(signature);
        expect(slot).toBeGreaterThan(0);
        expect(events).toEqual([]);
      },
    });

    expect(result).toEqual({
      initialized: false,
      transactionsProcessed: 2,
      tokensDiscovered: 0,
    });
    expect(commits).toEqual(['middle', 'newest']);
  });

  it('does not move the checkpoint when the saved signature is no longer in RPC history', async () => {
    const { repository, commits } = createRepository('expired');
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [{ signature: 'head', slot: 1 }],
      getTransaction: vi.fn(),
    };

    await expect(pollMarketOnce(rpc, repository)).rejects.toThrow(
      'outside RPC history',
    );
    expect(commits).toEqual([]);
    expect(rpc.getTransaction).not.toHaveBeenCalled();
  });

  it('does not advance past a transaction that RPC has not made available', async () => {
    const { repository, commits } = createRepository('old');
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'new', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async () => null,
    };

    await expect(pollMarketOnce(rpc, repository)).rejects.toThrow(
      'checkpoint was not advanced',
    );
    expect(commits).toEqual([]);
  });
});
