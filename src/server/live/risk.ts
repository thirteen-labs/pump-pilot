/**
 * Pure risk policy for assisted live trading (spec 0021). Runs on the
 * server before any unsigned transaction is prepared. No database
 * access: position, exposure, and daily-loss limits belong to the
 * full risk engine (#16) and are not enforced here yet.
 */

export const LIVE_RISK_POLICY_VERSION = 'live-risk-v1';

export type LiveRiskInput = {
  emergencyStop: boolean;
  inputMint: string;
  outputMint: string;
  amount: string;
};

export type LiveRiskDecision =
  | { allowed: true; policyVersion: string }
  | {
      allowed: false;
      code: string;
      message: string;
      policyVersion: string;
    };

export function evaluateLiveOrderRisk(input: LiveRiskInput): LiveRiskDecision {
  const policyVersion = LIVE_RISK_POLICY_VERSION;

  if (input.emergencyStop) {
    return {
      allowed: false,
      code: 'LIVE_EMERGENCY_STOP',
      message: 'Live trading is paused by emergency stop.',
      policyVersion,
    };
  }

  if (input.inputMint === input.outputMint) {
    return {
      allowed: false,
      code: 'LIVE_INVALID_PAIR',
      message: 'Input and output mints must differ.',
      policyVersion,
    };
  }

  // Amounts arrive as exact decimal strings: integer atomic units on
  // the Jupiter path, decimal SOL/token quantities on the Pump path.
  // Positivity is read off the string itself, so no float ever touches
  // an amount.
  if (!/^\d+(\.\d+)?$/.test(input.amount)) {
    return {
      allowed: false,
      code: 'LIVE_INVALID_AMOUNT',
      message: 'The order amount is invalid.',
      policyVersion,
    };
  }
  if (!/[1-9]/.test(input.amount)) {
    return {
      allowed: false,
      code: 'LIVE_INVALID_AMOUNT',
      message: 'The order amount must be greater than zero.',
      policyVersion,
    };
  }

  return { allowed: true, policyVersion };
}