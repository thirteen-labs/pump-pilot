import { describe, expect, it, vi } from 'vitest';
import {
  PUMP_CREATE_EVENT_DISCRIMINATOR,
  PUMP_PROGRAM_ADDRESS,
} from '../../src/server/market/pump-program';
import type {
  MarketRepository,
  TokenCommitEvent,
} from '../../src/server/market/repository';
import {
  pollMarketOnce,
  runMarketWorker,
  type MarketRpc,
} from '../../src/server/market/worker';

function createEventLog(): string[] {
  const borshString = (value: string): Buffer => {
    const text = Buffer.from(value);
    const length = Buffer.alloc(4);
    length.writeUInt32LE(text.length);
    return Buffer.concat([length, text]);
  };
  const key = (fill: number) => Buffer.alloc(32, fill);
  const timestamp = Buffer.alloc(8);
  timestamp.writeBigInt64LE(1n);
  const payload = Buffer.concat([
    PUMP_CREATE_EVENT_DISCRIMINATOR,
    borshString('Token'),
    borshString('TOK'),
    borshString(''),
    key(1),
    key(2),
    key(3),
    key(4),
    timestamp,
    Buffer.alloc(32),
    key(5),
    Buffer.from([0, 0]),
    key(6),
    Buffer.alloc(8),
    Buffer.alloc(10),
  ]);
  return [
    `Program ${PUMP_PROGRAM_ADDRESS} invoke [1]`,
    `Program data: ${payload.toString('base64')}`,
    `Program ${PUMP_PROGRAM_ADDRESS} success`,
  ];
}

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

  it('enriches created token events with captured mint risk data (spec 0019)', async () => {
    const { repository } = createRepository('old');
    const committed: TokenCommitEvent[] = [];
    const risk = {
      mintAuthority: null,
      freezeAuthority: 'CreatorAddress1111111111111111111111111',
      supplyAtomic: '1000000000000000',
    };
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'new', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async () => ({ slot: 2, failed: false, logs: createEventLog() }),
      getTokenRiskData: async (mint) => {
        expect(mint).toBe('4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi');
        return risk;
      },
    };

    const result = await pollMarketOnce(rpc, {
      ...repository,
      commitTransaction: async (_signature, _slot, events) => {
        committed.push(...events);
      },
    });

    expect(result.tokensDiscovered).toBe(1);
    expect(committed).toHaveLength(1);
    expect(committed[0]?.risk).toEqual(risk);
  });

  it('still commits the token when risk capture fails (spec 0019 AC2)', async () => {
    const { repository } = createRepository('old');
    const committed: TokenCommitEvent[] = [];
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'new', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async () => ({ slot: 2, failed: false, logs: createEventLog() }),
      getTokenRiskData: async () => {
        throw new Error('rpc unavailable');
      },
    };

    const result = await pollMarketOnce(rpc, {
      ...repository,
      commitTransaction: async (_signature, _slot, events) => {
        committed.push(...events);
      },
    });

    expect(result.tokensDiscovered).toBe(1);
    expect(committed).toHaveLength(1);
    expect(committed[0]?.risk).toBeNull();
  });

  it('enriches created token events with holder concentration when supplied (spec 0019)', async () => {
    const { repository } = createRepository('old');
    const committed: TokenCommitEvent[] = [];
    const holders = { topHolderShareBps: 2500, largestAccountsReturned: 2, vaultExcluded: true };
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'new', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async () => ({ slot: 2, failed: false, logs: createEventLog() }),
      getTokenRiskData: async () => ({
        mintAuthority: null,
        freezeAuthority: null,
        supplyAtomic: '1000000000000000',
      }),
      getHolderConcentration: async (mint, bondingCurve, supplyAtomic) => {
        expect(mint).toBe('4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi');
        expect(bondingCurve).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
        expect(supplyAtomic).toBe('1000000000000000');
        return holders;
      },
    };

    const result = await pollMarketOnce(rpc, {
      ...repository,
      commitTransaction: async (_signature, _slot, events) => {
        committed.push(...events);
      },
    });

    expect(result.tokensDiscovered).toBe(1);
    expect(committed[0]?.holders).toEqual(holders);
  });

  it('still commits risk data when holder capture fails (spec 0019)', async () => {
    const { repository } = createRepository('old');
    const committed: TokenCommitEvent[] = [];
    const rpc: MarketRpc = {
      getLatestSignature: vi.fn(),
      getSignaturesBefore: async () => [
        { signature: 'new', slot: 2 },
        { signature: 'old', slot: 1 },
      ],
      getTransaction: async () => ({ slot: 2, failed: false, logs: createEventLog() }),
      getTokenRiskData: async () => ({
        mintAuthority: null,
        freezeAuthority: null,
        supplyAtomic: '100',
      }),
      getHolderConcentration: async () => {
        throw new Error('rpc unavailable');
      },
    };

    const result = await pollMarketOnce(rpc, {
      ...repository,
      commitTransaction: async (_signature, _slot, events) => {
        committed.push(...events);
      },
    });

    expect(result.tokensDiscovered).toBe(1);
    expect(committed[0]?.risk?.supplyAtomic).toBe('100');
    expect(committed[0]?.holders).toBeNull();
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
