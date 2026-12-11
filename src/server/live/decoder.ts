import type { WalletChainTransaction } from '../market/solana-rpc';
import { SOL_DECIMALS, SOL_MINT } from '../paper/ledger';

/**
 * Pure decoder for finalized wallet transactions (spec 0006 step 5):
 * turns pre/post balance facts into exact ledger movements for the
 * tracked wallet. Classification is deliberately conservative:
 *
 * - One token mint moving against SOL cash is a buy or sell with known
 *   SOL consideration (the network fee is stripped out and recorded
 *   separately, never inside trade profit/loss).
 * - Anything else moving tokens without identifiable SOL consideration
 *   (transfers, token-for-token swaps) is a transfer with unknown
 *   basis — shown as unknown, never estimated.
 * - Wrapped-SOL token balances fold into the lamport cash movement so
 *   wrap/unwrap cannot double-count.
 *
 * Returns null when the transaction has no block time: the sync marks
 * the run incomplete instead of inventing an occurred-at time.
 */

export const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';

export type LiveMovement = {
  activityType: 'buy' | 'sell' | 'transfer_in' | 'transfer_out' | 'network_fee' | 'unknown';
  normalizedMint: string;
  sourceMint: string | null;
  tokenDecimals: number;
  /** Signed exact integer string. */
  quantityDeltaAtomic: string;
  /** Positive gross SOL consideration for buys/sells, else null. */
  valueSolLamports: string | null;
  occurredAt: Date;
};

type TokenDelta = { mint: string; delta: bigint; decimals: number };

function tokenDeltas(tx: WalletChainTransaction, walletAddress: string): TokenDelta[] {
  const byMint = new Map<string, TokenDelta>();
  const accumulate = (balances: WalletChainTransaction['preTokenBalances'], sign: 1n | -1n) => {
    for (const balance of balances) {
      if (balance.owner !== walletAddress) continue;
      const amount = BigInt(balance.amountAtomic) * sign;
      const existing = byMint.get(balance.mint);
      if (existing) {
        existing.delta += amount;
      } else {
        byMint.set(balance.mint, { mint: balance.mint, delta: amount, decimals: balance.decimals });
      }
    }
  };
  accumulate(tx.preTokenBalances, -1n);
  accumulate(tx.postTokenBalances, 1n);
  return [...byMint.values()]
    .filter((entry) => entry.delta !== 0n)
    .sort((a, b) => (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));
}

export function decodeWalletTransaction(
  tx: WalletChainTransaction,
  walletAddress: string,
): LiveMovement[] | null {
  if (tx.blockTime === null) return null;
  const occurredAt = new Date(tx.blockTime * 1000);
  const walletIndex = tx.accountKeys.indexOf(walletAddress);
  if (walletIndex === -1) return [];

  const isFeePayer = walletIndex === 0;
  const fee = isFeePayer ? tx.feeLamports : 0n;
  const lamportsDelta =
    (tx.postBalancesLamports[walletIndex] ?? 0n) - (tx.preBalancesLamports[walletIndex] ?? 0n);

  const movements: LiveMovement[] = [];

  if (!tx.failed) {
    const allDeltas = tokenDeltas(tx, walletAddress);
    // Wrapped SOL settling in/out of the wallet's wSOL account is cash
    // consideration too: folds into the gross below, and a pure
    // wrap/unwrap then nets to zero (fee entry only, no double count).
    const wrappedDelta =
      allDeltas.find((entry) => entry.mint === WRAPPED_SOL_MINT)?.delta ?? 0n;
    const deltas = allDeltas.filter((entry) => entry.mint !== WRAPPED_SOL_MINT);
    // Cash consideration excluding the network fee (the fee is its own
    // ledger entry). A buy makes this negative, a sell positive.
    const grossSolDelta = lamportsDelta + fee + wrappedDelta;
    const single = deltas.length === 1 ? deltas[0]! : null;

    if (single && grossSolDelta < 0n && single.delta > 0n) {
      movements.push({
        activityType: 'buy',
        normalizedMint: single.mint,
        sourceMint: single.mint,
        tokenDecimals: single.decimals,
        quantityDeltaAtomic: single.delta.toString(),
        valueSolLamports: (-grossSolDelta).toString(),
        occurredAt,
      });
    } else if (single && grossSolDelta > 0n && single.delta < 0n) {
      movements.push({
        activityType: 'sell',
        normalizedMint: single.mint,
        sourceMint: single.mint,
        tokenDecimals: single.decimals,
        quantityDeltaAtomic: single.delta.toString(),
        valueSolLamports: grossSolDelta.toString(),
        occurredAt,
      });
    } else if (deltas.length > 0) {
      for (const delta of deltas) {
        movements.push({
          activityType: delta.delta > 0n ? 'transfer_in' : 'transfer_out',
          normalizedMint: delta.mint,
          sourceMint: delta.mint,
          tokenDecimals: delta.decimals,
          quantityDeltaAtomic: delta.delta.toString(),
          valueSolLamports: null,
          occurredAt,
        });
      }
    } else if (grossSolDelta !== 0n) {
      // No token movement: a plain SOL transfer (or wrap/unwrap residue
      // already folded into the lamport delta).
      movements.push({
        activityType: grossSolDelta > 0n ? 'transfer_in' : 'transfer_out',
        normalizedMint: SOL_MINT,
        sourceMint: WRAPPED_SOL_MINT,
        tokenDecimals: SOL_DECIMALS,
        quantityDeltaAtomic: grossSolDelta.toString(),
        valueSolLamports: null,
        occurredAt,
      });
    }
  }

  if (isFeePayer && fee > 0n) {
    movements.push({
      activityType: 'network_fee',
      normalizedMint: SOL_MINT,
      sourceMint: WRAPPED_SOL_MINT,
      tokenDecimals: SOL_DECIMALS,
      quantityDeltaAtomic: (-fee).toString(),
      valueSolLamports: null,
      occurredAt,
    });
  }

  // Deterministic entry order (spec 0006): normalized mint ascending,
  // then larger (inflow) movements first within the same mint.
  return movements.sort((a, b) => {
    if (a.normalizedMint !== b.normalizedMint) return a.normalizedMint < b.normalizedMint ? -1 : 1;
    const deltaA = BigInt(a.quantityDeltaAtomic);
    const deltaB = BigInt(b.quantityDeltaAtomic);
    if (deltaA === deltaB) return 0;
    return deltaA > deltaB ? -1 : 1;
  });
}
