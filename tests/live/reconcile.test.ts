import { describe, expect, it } from 'vitest';

import {
  LIVE_ORDER_UNKNOWN_AFTER_MS,
  nextLiveOrderStatus,
  type LiveOrderStatus,
} from '../../src/server/live/reconcile';
import type { RpcSignatureStatus } from '../../src/server/market/solana-rpc';

const SUBMITTED_AT = new Date('2026-12-13T10:00:00.000Z');
const SOON_AFTER = new Date('2026-12-13T10:01:00.000Z');
const DAY_AFTER = new Date(SUBMITTED_AT.getTime() + LIVE_ORDER_UNKNOWN_AFTER_MS + 1);

function rpcStatus(
  overrides: Partial<RpcSignatureStatus> = {},
): RpcSignatureStatus {
  return {
    slot: 400_000_000,
    confirmations: 10,
    err: null,
    confirmationStatus: 'finalized',
    ...overrides,
  };
}

function next(
  current: LiveOrderStatus,
  rpc: RpcSignatureStatus | null,
  now: Date = SOON_AFTER,
) {
  return nextLiveOrderStatus({ current, rpcStatus: rpc, submittedAt: SUBMITTED_AT, now });
}

describe('nextLiveOrderStatus', () => {
  it('confirms a finalized or confirmed transaction', () => {
    expect(next('submitted', rpcStatus({ confirmationStatus: 'finalized' }))).toBe('confirmed');
    expect(next('submitted', rpcStatus({ confirmationStatus: 'confirmed' }))).toBe('confirmed');
  });

  it('fails a transaction the RPC reports an error for', () => {
    expect(
      next('submitted', rpcStatus({ err: { InstructionError: [0, 'Custom'] } })),
    ).toBe('failed');
  });

  it('keeps a processed only transaction submitted', () => {
    expect(next('submitted', rpcStatus({ confirmationStatus: 'processed' }))).toBe('submitted');
  });

  it('keeps an unseen but fresh signature submitted', () => {
    expect(next('submitted', null)).toBe('submitted');
  });

  it('marks a never seen signature unknown after a day', () => {
    expect(next('submitted', null, DAY_AFTER)).toBe('unknown');
  });

  it('never moves terminal states', () => {
    for (const terminal of ['confirmed', 'failed', 'unknown'] as const) {
      expect(next(terminal, rpcStatus({ err: { InstructionError: [0, 'Custom'] } }))).toBe(
        terminal,
      );
      expect(next(terminal, null, DAY_AFTER)).toBe(terminal);
    }
  });
});
