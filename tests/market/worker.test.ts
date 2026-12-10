import { describe, expect, it, vi } from 'vitest';
import type { MarketRepository } from '../../src/server/market/repository';
import {
  pollMarketOnce,
  runMarketWorker,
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
    touchCheckpoint: async () => {},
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

  it('commits in signature order even when concurrent fetches finish out of order', async () => {
    const { repository, commits } = createRepository('old');
    const delays: Record<string, number> = { a: 30, b: 15, c: 0 };
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'c', slot: 4 },
        { signature: 'b', slot: 3 },
        { signature: 'a', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async (signature) => {
        await new Promise((resolve) => setTimeout(resolve, delays[signature] ?? 0));
        return { slot: 2, failed: false, logs: [] };
      },
    };

    await pollMarketOnce(rpc, repository);

    expect(commits).toEqual(['a', 'b', 'c']);
  });

  it('jumps the checkpoint to the head when the backlog exceeds the safe recovery limit', async () => {
    const { repository, commits, getCheckpoint } = createRepository('old');
    let pageNumber = 0;
    const rpc: MarketRpc = {
      getLatestSignature: async () => ({ signature: 'head', slot: 99999 }),
      getSignaturesBefore: async (_before, limit) => {
        pageNumber += 1;
        return Array.from({ length: limit }, (_, index) => ({
          signature: `page-${pageNumber}-${index}`,
          slot: 10000 - pageNumber * 1000 - index,
        }));
      },
      getTransaction: vi.fn(),
    };

    const result = await pollMarketOnce(rpc, repository);

    expect(result).toEqual({
      initialized: false,
      transactionsProcessed: 0,
      tokensDiscovered: 0,
      skippedSignaturesAtLeast: 11_000,
    });
    expect(getCheckpoint()).toBe('head');
    expect(commits).toEqual([]);
    expect(rpc.getTransaction).not.toHaveBeenCalled();
  });

  it('retries a rate-limited transaction fetch and then commits it', async () => {
    const { repository, commits } = createRepository('old');
    let attempts = 0;
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'new', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async () => {
        attempts += 1;
        if (attempts < 3) {
          throw Object.assign(new Error('rate limited'), { status: 429, retryAfterMs: 1 });
        }
        return { slot: 2, failed: false, logs: [] };
      },
    };

    await pollMarketOnce(rpc, repository);

    expect(attempts).toBe(3);
    expect(commits).toEqual(['new']);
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

describe('runMarketWorker heartbeat', () => {
  it('touches the checkpoint after a successful poll, including idle ones', async () => {
    const controller = new AbortController();
    let touches = 0;
    const { repository } = createRepository('head');
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [{ signature: 'head', slot: 1 }],
      getTransaction: vi.fn(),
    };

    await runMarketWorker(
      rpc,
      {
        ...repository,
        touchCheckpoint: async () => {
          touches += 1;
          controller.abort();
        },
      },
      1,
      controller.signal,
    );

    expect(touches).toBe(1);
  });
});
