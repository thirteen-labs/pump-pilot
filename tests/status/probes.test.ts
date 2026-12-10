import { describe, expect, it } from 'vitest';

import { isComponentStale } from '../../src/features/status/contracts';
import { SolanaRpcClient } from '../../src/server/market/solana-rpc';
import { getSystemStatus, type ProbeDependencies } from '../../src/server/status/probes';
import { createRateLimiter } from '../../src/server/status/rate-limit';

function healthyDeps(overrides: Partial<ProbeDependencies> = {}): ProbeDependencies {
  return {
    checkDatabase: async () => {},
    readWorkerCheckpointAt: async () => new Date('2026-12-10T12:00:00.000Z'),
    checkSolanaRpc: async () => true,
    now: () => Date.parse('2026-12-10T12:00:00.000Z'),
    ...overrides,
  };
}

function statusOf(status: Awaited<ReturnType<typeof getSystemStatus>>, id: string) {
  return status.components.find((c) => c.id === id)?.status;
}

describe('getSystemStatus', () => {
  it('reports all four components operational when every probe succeeds', async () => {
    const status = await getSystemStatus(healthyDeps());
    expect(status.components.map((c) => c.id)).toEqual([
      'api',
      'database',
      'marketWorker',
      'solanaRpc',
    ]);
    expect(status.components.every((c) => c.status === 'operational')).toBe(true);
    expect(status.generatedAt).toBe('2026-12-10T12:00:00.000Z');
  });

  it('marks a failing database unavailable without hiding healthy components', async () => {
    const status = await getSystemStatus(
      healthyDeps({
        checkDatabase: async () => {
          throw new Error('connection refused with secret details');
        },
      }),
    );
    expect(statusOf(status, 'database')).toBe('unavailable');
    expect(statusOf(status, 'api')).toBe('operational');
    expect(statusOf(status, 'solanaRpc')).toBe('operational');
    // Raw error text must never reach the public payload.
    expect(JSON.stringify(status)).not.toContain('secret');
  });

  it('reports the market worker unknown when no checkpoint exists yet', async () => {
    const status = await getSystemStatus(
      healthyDeps({ readWorkerCheckpointAt: async () => null }),
    );
    expect(statusOf(status, 'marketWorker')).toBe('unknown');
  });

  it('reports the market worker operational for a heartbeat inside the freshness window', async () => {
    // 90s old: older than the default poll gap but inside the 2-minute
    // window that covers the maximum configured 60s poll interval.
    const status = await getSystemStatus(
      healthyDeps({
        readWorkerCheckpointAt: async () => new Date('2026-12-10T11:58:30.000Z'),
      }),
    );
    expect(statusOf(status, 'marketWorker')).toBe('operational');
  });

  it('reports the market worker degraded when its heartbeat is stale', async () => {
    const status = await getSystemStatus(
      healthyDeps({
        readWorkerCheckpointAt: async () => new Date('2026-12-10T11:00:00.000Z'),
      }),
    );
    expect(statusOf(status, 'marketWorker')).toBe('degraded');
  });

  it('reports the Solana RPC degraded when it resolves unhealthy', async () => {
    const status = await getSystemStatus(
      healthyDeps({ checkSolanaRpc: async () => false }),
    );
    expect(statusOf(status, 'solanaRpc')).toBe('degraded');
  });

  it('reports a probe that never answers as unknown after the deadline', async () => {
    const status = await getSystemStatus(
      healthyDeps({
        checkDatabase: () => new Promise<void>(() => {}),
      }),
      10,
    );
    expect(statusOf(status, 'database')).toBe('unknown');
    expect(statusOf(status, 'api')).toBe('operational');
  });
});

describe('SolanaRpcClient.getHealth', () => {
  it('returns true for an ok health result and degraded-mappable 429 on rate limit', async () => {
    const okClient = new SolanaRpcClient('https://rpc.example', async () =>
      Response.json({ jsonrpc: '2.0', id: 1, result: 'ok' }),
    );
    await expect(okClient.getHealth()).resolves.toBe(true);

    const limitedClient = new SolanaRpcClient('https://rpc.example', async () =>
      Response.json(
        { error: { code: -32005, message: 'slow down' } },
        { status: 429 },
      ),
    );
    const status = await getSystemStatus(
      healthyDeps({ checkSolanaRpc: () => limitedClient.getHealth() }),
    );
    expect(statusOf(status, 'solanaRpc')).toBe('degraded');
  });
});

describe('createRateLimiter', () => {
  it('allows the burst then blocks until tokens refill', () => {
    const limiter = createRateLimiter(3, 60); // burst 3, refill 1/second
    const t0 = 0;
    expect(limiter.allow('caller', t0)).toBe(true);
    expect(limiter.allow('caller', t0)).toBe(true);
    expect(limiter.allow('caller', t0)).toBe(true);
    expect(limiter.allow('caller', t0)).toBe(false);
    expect(limiter.allow('other', t0)).toBe(true);
    expect(limiter.allow('caller', t0 + 1_000)).toBe(true);
  });

  it('reports a retry delay when the bucket is empty', () => {
    const limiter = createRateLimiter(1, 60);
    expect(limiter.allow('caller', 0)).toBe(true);
    expect(limiter.retryAfterSeconds('caller', 0)).toBeGreaterThan(0);
    expect(limiter.retryAfterSeconds('caller', 1_000)).toBe(0);
  });
});

describe('isComponentStale', () => {
  it('is stale only after 60 seconds', () => {
    const checkedAt = '2026-12-10T12:00:00.000Z';
    const t0 = Date.parse(checkedAt);
    expect(isComponentStale(checkedAt, t0)).toBe(false);
    expect(isComponentStale(checkedAt, t0 + 60_000)).toBe(false);
    expect(isComponentStale(checkedAt, t0 + 60_001)).toBe(true);
    expect(isComponentStale('not-a-date', t0)).toBe(true);
  });
});
