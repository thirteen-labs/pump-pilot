import type {
  ComponentHealth,
  ComponentStatus,
  SystemStatus,
} from '@/features/status/contracts';
import { SolanaRpcError } from '../market/solana-rpc';

/**
 * Safe component probes for the public status endpoint (spec 0011).
 * Each probe has a 3s deadline; a timeout is `unknown`, a provider rate
 * limit (HTTP 429) is `degraded`, and any other failure is `unavailable`.
 * No raw error text ever leaves this module.
 */
export const PROBE_TIMEOUT_MS = 3_000;

/**
 * Max heartbeat age for the market worker to read as operational. The
 * poll interval is configurable up to 60s (see server config), so the
 * freshness window is 2 minutes: a full poll cycle plus its duration.
 */
export const WORKER_FRESH_MS = 120_000;

export type ProbeDependencies = {
  /** Resolves when the database answers a trivial query. */
  checkDatabase: () => Promise<void>;
  /**
   * Resolves with the market worker checkpoint `updatedAt` timestamp, or
   * null when no checkpoint row exists yet. The worker heartbeats this
   * row on every successful poll (feature #25).
   */
  readWorkerCheckpointAt: () => Promise<Date | null>;
  /** Resolves true when the Solana RPC reports healthy. */
  checkSolanaRpc: () => Promise<boolean>;
  now?: () => number;
};

const COMPONENT_LABELS: Record<ComponentHealth['id'], string> = {
  api: 'App API',
  database: 'Database',
  marketWorker: 'Market worker',
  solanaRpc: 'Solana RPC',
};

async function runProbe(
  run: () => Promise<ComponentStatus>,
  timeoutMs: number,
): Promise<ComponentStatus> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<ComponentStatus>((resolve) => {
    timer = setTimeout(() => resolve('unknown'), timeoutMs);
  });

  try {
    return await Promise.race([run(), deadline]);
  } catch (error) {
    if (error instanceof SolanaRpcError && error.status === 429) {
      return 'degraded';
    }
    return 'unavailable';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function probeComponent(
  id: ComponentHealth['id'],
  run: () => Promise<ComponentStatus>,
  timeoutMs: number,
  now: () => number,
): Promise<ComponentHealth> {
  const status = await runProbe(run, timeoutMs);
  return {
    id,
    label: COMPONENT_LABELS[id],
    status,
    checkedAt: new Date(now()).toISOString(),
  };
}

export async function getSystemStatus(
  deps: ProbeDependencies,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<SystemStatus> {
  const now = deps.now ?? Date.now;

  const [database, marketWorker, solanaRpc] = await Promise.all([
    probeComponent('database', async () => {
      await deps.checkDatabase();
      return 'operational';
    }, timeoutMs, now),
    probeComponent('marketWorker', async () => {
      const checkpointAt = await deps.readWorkerCheckpointAt();
      // No checkpoint row yet: the worker has never committed state, so its
      // health is unknown rather than operational. The worker heartbeats
      // the checkpoint row on every successful poll, so a row older than
      // the freshness window means the loop is stalled or has stopped.
      if (checkpointAt === null) return 'unknown';
      return now() - checkpointAt.getTime() <= WORKER_FRESH_MS
        ? 'operational'
        : 'degraded';
    }, timeoutMs, now),
    probeComponent('solanaRpc', async () => {
      const healthy = await deps.checkSolanaRpc();
      return healthy ? 'operational' : 'degraded';
    }, timeoutMs, now),
  ]);

  // The API component is this process answering the status request itself.
  const api: ComponentHealth = {
    id: 'api',
    label: COMPONENT_LABELS.api,
    status: 'operational',
    checkedAt: new Date(now()).toISOString(),
  };

  return {
    components: [api, database, marketWorker, solanaRpc],
    generatedAt: new Date(now()).toISOString(),
  };
}
