import { describe, expect, it } from 'vitest';

import {
  evaluateLiveOrderRisk,
  LIVE_RISK_POLICY_VERSION,
  type LiveRiskInput,
} from '../../src/server/live/risk';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const TOKEN_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

function input(overrides: Partial<LiveRiskInput> = {}): LiveRiskInput {
  return {
    emergencyStop: false,
    inputMint: SOL_MINT,
    outputMint: TOKEN_MINT,
    amount: '1000000000',
    ...overrides,
  };
}

describe('evaluateLiveOrderRisk', () => {
  it('allows a valid integer atomic amount', () => {
    expect(evaluateLiveOrderRisk(input())).toEqual({
      allowed: true,
      policyVersion: LIVE_RISK_POLICY_VERSION,
    });
  });

  it('allows decimal amounts from the Pump path', () => {
    for (const amount of ['0.001', '1.5', '10.0', '0.000000001']) {
      expect(evaluateLiveOrderRisk(input({ amount })).allowed).toBe(true);
    }
  });

  it('rejects every order while the emergency stop is on', () => {
    const decision = evaluateLiveOrderRisk(input({ emergencyStop: true }));
    expect(decision).toMatchObject({
      allowed: false,
      code: 'LIVE_EMERGENCY_STOP',
      policyVersion: LIVE_RISK_POLICY_VERSION,
    });
  });

  it('rejects a same mint pair', () => {
    const decision = evaluateLiveOrderRisk(input({ outputMint: SOL_MINT }));
    expect(decision).toMatchObject({ allowed: false, code: 'LIVE_INVALID_PAIR' });
  });

  it('rejects zero amounts in integer and decimal form', () => {
    for (const amount of ['0', '0.0', '00.00']) {
      expect(evaluateLiveOrderRisk(input({ amount }))).toMatchObject({
        allowed: false,
        code: 'LIVE_INVALID_AMOUNT',
        message: 'The order amount must be greater than zero.',
      });
    }
  });

  it('rejects malformed amounts', () => {
    for (const amount of ['', 'abc', '1.2.3', '-1', '1e3', '.5', '1 ']) {
      expect(evaluateLiveOrderRisk(input({ amount }))).toMatchObject({
        allowed: false,
        code: 'LIVE_INVALID_AMOUNT',
        message: 'The order amount is invalid.',
      });
    }
  });
});
