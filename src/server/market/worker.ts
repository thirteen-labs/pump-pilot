import { safeErrorMessage } from '../logging';
import { parsePumpCreateEvents } from './pump-events';
import type { MarketRepository } from './repository';
import type { RpcSignature, RpcTransaction, SolanaRpcClient } from './solana-rpc';

const SIGNATURE_PAGE_SIZE = 1_000;
const MAX_BACKFILL_SIGNATURES = 10_000;

export interface MarketRpc {
  getLatestSignature(): Promise<RpcSignature | null>;
  getSignaturesBefore(before: string | null, limit: number): Promise<RpcSignature[]>;
  getTransaction(signature: string): Promise<RpcTransaction | null>;
}

export interface MarketPollResult {
  initialized: boolean;
  transactionsProcessed: number;
  tokensDiscovered: number;
}

export async function pollMarketOnce(
  rpc: MarketRpc,
  repository: MarketRepository,
): Promise<MarketPollResult> {
  const checkpoint = await repository.getCheckpoint();
  // A null checkpoint means initialization found no RPC head. Retry from the
  // current head instead of treating it as a valid cursor and backfilling history.
  if (checkpoint === undefined || checkpoint === null) {
    const latest = await rpc.getLatestSignature();
    await repository.initializeCheckpoint(latest?.signature ?? null);
    return { initialized: true, transactionsProcessed: 0, tokensDiscovered: 0 };
  }

  const pending: RpcSignature[] = [];
  let before: string | null = null;
  let foundCheckpoint = false;

  while (pending.length <= MAX_BACKFILL_SIGNATURES) {
    const page = await rpc.getSignaturesBefore(before, SIGNATURE_PAGE_SIZE);
    if (page.length === 0) break;

    const checkpointIndex = checkpoint
      ? page.findIndex((signature) => signature.signature === checkpoint)
      : -1;
    if (checkpointIndex >= 0) {
      pending.push(...page.slice(0, checkpointIndex));
      foundCheckpoint = true;
      break;
    }

    pending.push(...page);
    before = page.at(-1)?.signature ?? null;
    if (page.length < SIGNATURE_PAGE_SIZE) break;
  }

  if (pending.length > MAX_BACKFILL_SIGNATURES) {
    throw new Error('Market backlog exceeded the safe recovery limit; checkpoint was not advanced.');
  }
  if (!foundCheckpoint) {
    throw new Error('Market checkpoint is outside RPC history; ingestion paused to prevent a silent data gap.');
  }

  pending.reverse();
  let tokensDiscovered = 0;

  for (const signature of pending) {
    const transaction = await rpc.getTransaction(signature.signature);
    if (!transaction) {
      throw new Error(`Solana RPC did not return transaction ${signature.signature}; checkpoint was not advanced.`);
    }

    const events = transaction.failed ? [] : parsePumpCreateEvents(transaction.logs);
    await repository.commitTransaction(
      signature.signature,
      transaction.slot,
      events,
    );
    tokensDiscovered += events.length;
  }

  return {
    initialized: false,
    transactionsProcessed: pending.length,
    tokensDiscovered,
  };
}

export async function runMarketWorker(
  rpc: SolanaRpcClient,
  repository: MarketRepository,
  pollIntervalMs: number,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    try {
      const result = await pollMarketOnce(rpc, repository);
      console.info(JSON.stringify({ level: 'info', event: 'market.poll.complete', ...result }));
    } catch (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'market.poll.failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: safeErrorMessage(error),
      }));
    }

    if (!signal.aborted) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, pollIntervalMs);
        const onAbort = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', onAbort);
          resolve();
        };
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) onAbort();
      });
    }
  }
}
