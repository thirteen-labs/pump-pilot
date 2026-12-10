import { eq, sql } from 'drizzle-orm';

import { SystemStatusSchema } from '@/features/status/contracts';
import { readServerConfig } from '@/server/config';
import { getDatabase } from '@/server/database/client';
import { SolanaRpcClient } from '@/server/market/solana-rpc';
import { MARKET_WORKER_ID } from '@/server/market/repository';
import { workerCheckpoints } from '@/server/database/schema';
import { getSystemStatus, type ProbeDependencies } from '@/server/status/probes';
import { statusRateLimiter } from '@/server/status/rate-limit';

/**
 * Public aggregate health (spec 0011): coarse per-component states only.
 * Always answers 200 with independent component states so one failing
 * dependency never hides the healthy ones; rate limited per caller.
 */
export async function GET(request: Request): Promise<Response> {
  const callerKey =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const nowMs = Date.now();

  if (!statusRateLimiter.allow(callerKey, nowMs)) {
    return Response.json(
      {
        error: {
          code: 'RATE_LIMITED',
          message: 'Status checks are limited. Please wait and try again.',
        },
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(statusRateLimiter.retryAfterSeconds(callerKey, nowMs)),
        },
      },
    );
  }

  const deps: ProbeDependencies = {
    checkDatabase: async () => {
      await getDatabase().db.execute(sql`select 1`);
    },
    readWorkerCheckpointAt: async () => {
      const [row] = await getDatabase()
        .db.select({ updatedAt: workerCheckpoints.updatedAt })
        .from(workerCheckpoints)
        .where(eq(workerCheckpoints.workerId, MARKET_WORKER_ID))
        .limit(1);
      return row?.updatedAt ?? null;
    },
    checkSolanaRpc: async () => {
      const config = readServerConfig();
      return new SolanaRpcClient(config.SOLANA_RPC_HTTP_URL).getHealth();
    },
    // checkedAt is stamped when each probe completes, so use the real clock.
  };

  const status = await getSystemStatus(deps);
  return Response.json(SystemStatusSchema.parse(status));
}
