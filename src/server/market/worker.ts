import { safeErrorMessage } from '../logging';
import { parsePumpCreateEvents } from './pump-events';
import type { MarketRepository, TokenCommitEvent } from './repository';
import type { HolderConcentrationData, TokenRiskData } from './risk-capture';
import type { RpcSignature, RpcTransaction } from './solana-rpc';

const SIGNATURE_PAGE_SIZE = 1_000;
const MAX_BACKFILL_SIGNATURES = 10_000;
const TRANSACTION_FETCH_CONCURRENCY = 3;
const MAX_TRANSACTION_ATTEMPTS = 4;
const RATE_LIMIT_RETRY_CAP_MS = 30_000;
const RATE_LIMIT_POLL_BACKOFF_MS = 15_000;

export interface MarketRpc {
  getLatestSignature(): Promise<RpcSignature | null>;
  getSignaturesBefore(before: string | null, limit: number): Promise<RpcSignature[]>;
  getTransaction(signature: string): Promise<RpcTransaction | null>;
  /** Optional mint risk facts capture (spec 0019). Absent on test fakes. */
  getTokenRiskData?(mint: string): Promise<TokenRiskData | null>;
  /** Optional holder-concentration capture excluding the vault (spec 0019 follow-up). */
  getHolderConcentration?(
    mint: string,
    bondingCurve: string | null,
    supplyAtomic: string,
  ): Promise<HolderConcentrationData | null>;
}

export interface MarketPollResult {
  initialized: boolean;
  transactionsProcessed: number;
  tokensDiscovered: number;
  // Set only when a backlog larger than the safe recovery limit is skipped
  // by jumping the checkpoint to the current head. The true skipped count
  // can be higher; this is the number scanned before giving up.
  skippedSignaturesAtLeast?: number;
}

function errorStatus(error: unknown): number | null {
  if (!(error instanceof Error) || !('status' in error)) return null;
  const status = (error as { status: unknown }).status;
  return typeof status === 'number' ? status : null;
}

function errorRetryAfterMs(error: unknown): number | null {
  if (!(error instanceof Error) || !('retryAfterMs' in error)) return null;
  const retryAfterMs = (error as { retryAfterMs: unknown }).retryAfterMs;
  return typeof retryAfterMs === 'number' && retryAfterMs >= 0 ? retryAfterMs : null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchTransactionWithRetry(
  rpc: MarketRpc,
  signature: string,
): Promise<RpcTransaction | null> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await rpc.getTransaction(signature);
    } catch (error) {
      if (errorStatus(error) !== 429 || attempt >= MAX_TRANSACTION_ATTEMPTS) {
        throw error;
      }
      const backoffMs = Math.min(
        RATE_LIMIT_RETRY_CAP_MS,
        Math.max(errorRetryAfterMs(error) ?? 0, 1_000 * 2 ** (attempt - 1)),
      );
      await delay(backoffMs);
    }
  }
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
    // The gap is too large to replay: at live program volume it would take
    // hours and fall further behind while replaying. Jump to the current
    // head so ingestion resumes for fresh signatures instead of pausing
    // forever. The skipped count is reported in the poll result/log.
    const latest = await rpc.getLatestSignature();
    await repository.initializeCheckpoint(latest?.signature ?? null);
    return {
      initialized: false,
      transactionsProcessed: 0,
      tokensDiscovered: 0,
      skippedSignaturesAtLeast: pending.length,
    };
  }
  if (!foundCheckpoint) {
    throw new Error('Market checkpoint is outside RPC history; ingestion paused to prevent a silent data gap.');
  }

  pending.reverse();
  let tokensDiscovered = 0;

  // Fetch transactions in bounded concurrent chunks (sequential fetching
  // cannot keep up with live program volume), but commit strictly in
  // signature order so the checkpoint never jumps over an unprocessed
  // transaction. A chunk that fails to load commits nothing; earlier
  // chunks stay committed and the next poll retries from there.
  for (let offset = 0; offset < pending.length; offset += TRANSACTION_FETCH_CONCURRENCY) {
    const chunk = pending.slice(offset, offset + TRANSACTION_FETCH_CONCURRENCY);
    const fetched = await Promise.all(
      chunk.map(async (signature) => {
        const transaction = await fetchTransactionWithRetry(rpc, signature.signature);
        if (!transaction) {
          throw new Error(`Solana RPC did not return transaction ${signature.signature}; checkpoint was not advanced.`);
        }
        return { signature: signature.signature, transaction };
      }),
    );

    for (const { signature, transaction } of fetched) {
      const parsedEvents = transaction.failed ? [] : parsePumpCreateEvents(transaction.logs);
      const events: TokenCommitEvent[] = [];
      for (const event of parsedEvents) {
        // Risk capture must never block ingestion (spec 0019 AC2): a failed
        // or unreadable read commits the token without risk fields and the
        // backfill script can fill them later.
        let risk: TokenRiskData | null = null;
        if (rpc.getTokenRiskData) {
          try {
            risk = await rpc.getTokenRiskData(event.mint);
          } catch (error) {
            console.error(JSON.stringify({
              level: 'error',
              event: 'token.risk_capture_failed',
              errorName: error instanceof Error ? error.name : 'UnknownError',
              errorMessage: safeErrorMessage(error),
            }));
          }
        }
        // Holder concentration needs the captured supply and fails
        // independently: it never blocks ingestion or the risk fields.
        let holders: HolderConcentrationData | null = null;
        if (risk && rpc.getHolderConcentration) {
          try {
            holders = await rpc.getHolderConcentration(event.mint, event.bondingCurve, risk.supplyAtomic);
          } catch (error) {
            console.error(JSON.stringify({
              level: 'error',
              event: 'token.holders_capture_failed',
              errorName: error instanceof Error ? error.name : 'UnknownError',
              errorMessage: safeErrorMessage(error),
            }));
          }
        }
        events.push({ ...event, risk, holders });
      }
      await repository.commitTransaction(signature, transaction.slot, events);
      tokensDiscovered += events.length;
    }
  }

  return {
    initialized: false,
    transactionsProcessed: pending.length,
    tokensDiscovered,
  };
}

export async function runMarketWorker(
  rpc: MarketRpc,
  repository: MarketRepository,
  pollIntervalMs: number,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    let waitMs = pollIntervalMs;
    try {
      const result = await pollMarketOnce(rpc, repository);
      // Heartbeat on every successful poll (even idle ones) so status can
      // distinguish a live worker from a stalled one.
      await repository.touchCheckpoint();
      console.info(JSON.stringify({ level: 'info', event: 'market.poll.complete', ...result }));
    } catch (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'market.poll.failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: safeErrorMessage(error),
      }));
      if (errorStatus(error) === 429) {
        // Do not hammer a rate-limited provider every poll interval.
        waitMs = Math.max(
          pollIntervalMs,
          Math.min(errorRetryAfterMs(error) ?? RATE_LIMIT_POLL_BACKOFF_MS, 60_000),
        );
      }
    }

    if (!signal.aborted) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, waitMs);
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
