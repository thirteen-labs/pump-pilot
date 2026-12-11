/**
 * Paper wallet: on-device simulated SOL balance for Paper mode.
 *
 * Money is handled as lamports (BigInt) end to end — never float math.
 * There is no server account yet, so this wallet lives in on-device
 * storage and no real SOL ever moves. Live mode stays locked.
 */

export const LAMPORTS_PER_SOL = 1_000_000_000n;
const SOL_DECIMALS = 9;

export const PAPER_WALLET_STORAGE_KEY = 'paperWallet';
export const MAX_WALLET_TRANSACTIONS = 50;

export const PAPER_WALLET_READ_ERROR =
  'Could not load your paper wallet. Starting from 0 SOL.';
export const PAPER_WALLET_SAVE_ERROR =
  'Could not save your paper wallet. Your balance was not changed.';

export type WalletDirection = 'deposit' | 'withdraw';

export type WalletTransaction = {
  id: string;
  direction: WalletDirection;
  amountLamports: string;
  balanceAfterLamports: string;
  occurredAt: string;
};

export type PaperWallet = {
  balanceLamports: string;
  transactions: WalletTransaction[];
};

export type PaperWalletStore = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
};

export const EMPTY_PAPER_WALLET: PaperWallet = {
  balanceLamports: '0',
  transactions: [],
};

export type SolParseResult =
  | { ok: true; lamports: bigint }
  | { ok: false; error: string };

/**
 * Parse a user-entered SOL amount into lamports.
 * Accepts "1", "1.5", ".5" with up to 9 decimal places. Rejects empty,
 * negative, exponent/comma notation, more than 9 decimals, and zero.
 */
export function parseSolToLamports(input: string): SolParseResult {
  const value = input.trim();

  if (value.length === 0) {
    return { ok: false, error: 'Enter an amount in SOL.' };
  }
  if (value.startsWith('-')) {
    return { ok: false, error: 'Amount cannot be negative.' };
  }
  if (!/^\d*(\.\d*)?$/.test(value) || value === '.') {
    return { ok: false, error: 'Enter a valid amount in SOL, for example 1.5.' };
  }

  const [wholePart, fractionPart = ''] = value.split('.');
  if (fractionPart.length > SOL_DECIMALS) {
    return { ok: false, error: 'Use at most 9 decimal places.' };
  }

  const whole = wholePart.length > 0 ? BigInt(wholePart) : 0n;
  const fraction = BigInt(fractionPart.padEnd(SOL_DECIMALS, '0') || '0');
  const lamports = whole * LAMPORTS_PER_SOL + fraction;

  if (lamports <= 0n) {
    return { ok: false, error: 'Amount must be greater than 0 SOL.' };
  }
  return { ok: true, lamports };
}

/** Format lamports as a plain SOL decimal string, trailing zeros trimmed. */
export function formatLamportsToSol(lamports: bigint | string): string {
  const value = typeof lamports === 'bigint' ? lamports : BigInt(lamports);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / LAMPORTS_PER_SOL;
  const fraction = (absolute % LAMPORTS_PER_SOL)
    .toString()
    .padStart(SOL_DECIMALS, '0')
    .replace(/0+$/, '');

  const sign = negative ? '-' : '';
  return fraction.length > 0 ? `${sign}${whole}.${fraction}` : `${sign}${whole}`;
}

export function formatSolAmount(lamports: bigint | string): string {
  return `${formatLamportsToSol(lamports)} SOL`;
}

/**
 * Solana public-key validation for the read-only Live wallet import
 * (spec 0006): the input must be a base58 string decoding to exactly 32
 * bytes. This validates shape only — a public address is public
 * information and ownership is never verified or signed for.
 */
const BASE58_VALUES = new Map(
  [...'123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'].map((char, index) => [
    char,
    index,
  ]),
);

export type PublicKeyParseResult =
  | { ok: true; address: string }
  | { ok: false; error: string };

export function parseSolanaPublicKey(input: string): PublicKeyParseResult {
  const invalid = {
    ok: false as const,
    error: 'That is not a valid Solana wallet address. Paste the full public address.',
  };
  const value = input.trim();
  if (value.length < 32 || value.length > 44) return invalid;

  let leadingZeroBytes = 0;
  while (leadingZeroBytes < value.length && value[leadingZeroBytes] === '1') {
    leadingZeroBytes += 1;
  }

  const decoded: number[] = [];
  for (const char of value) {
    const digit = BASE58_VALUES.get(char);
    if (digit === undefined) return invalid;
    let carry = digit;
    for (let index = decoded.length - 1; index >= 0; index -= 1) {
      carry += 58 * decoded[index]!;
      decoded[index] = carry % 256;
      carry = Math.floor(carry / 256);
    }
    while (carry > 0) {
      decoded.unshift(carry % 256);
      carry = Math.floor(carry / 256);
    }
  }

  if (leadingZeroBytes + decoded.length !== 32) return invalid;
  return { ok: true, address: value };
}

export function isSolanaPublicKey(input: string): boolean {
  return parseSolanaPublicKey(input).ok;
}

/** Short display form for addresses and mints: `Abcd…wxyz`. */
export function shortAddressLabel(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

export type ApplyWalletResult =
  | { ok: true; wallet: PaperWallet }
  | { ok: false; error: string };

/**
 * Apply a deposit/withdrawal to a wallet. Pure: returns a new wallet on
 * success (newest transaction first, capped) and never mutates the input.
 * Withdrawing more than the balance fails and leaves the wallet unchanged.
 */
export function applyWalletTransaction(
  wallet: PaperWallet,
  direction: WalletDirection,
  amountLamports: bigint,
  meta: { id: string; occurredAt: string }
): ApplyWalletResult {
  if (amountLamports <= 0n) {
    return { ok: false, error: 'Amount must be greater than 0 SOL.' };
  }

  const balance = BigInt(wallet.balanceLamports);
  let nextBalance: bigint;

  if (direction === 'deposit') {
    nextBalance = balance + amountLamports;
  } else {
    if (amountLamports > balance) {
      return {
        ok: false,
        error: `Insufficient paper balance. Available ${formatSolAmount(balance)}.`,
      };
    }
    nextBalance = balance - amountLamports;
  }

  const transaction: WalletTransaction = {
    id: meta.id,
    direction,
    amountLamports: amountLamports.toString(),
    balanceAfterLamports: nextBalance.toString(),
    occurredAt: meta.occurredAt,
  };

  return {
    ok: true,
    wallet: {
      balanceLamports: nextBalance.toString(),
      transactions: [transaction, ...wallet.transactions].slice(
        0,
        MAX_WALLET_TRANSACTIONS
      ),
    },
  };
}

function isLamportsString(value: unknown): value is string {
  return typeof value === 'string' && /^\d+$/.test(value);
}

function isWalletTransaction(value: unknown): value is WalletTransaction {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    (candidate.direction === 'deposit' || candidate.direction === 'withdraw') &&
    isLamportsString(candidate.amountLamports) &&
    isLamportsString(candidate.balanceAfterLamports) &&
    typeof candidate.occurredAt === 'string' &&
    candidate.occurredAt.length > 0
  );
}

export function parseStoredPaperWallet(raw: string | null): {
  wallet: PaperWallet;
  failed: boolean;
} {
  if (raw === null || raw === '') {
    return { wallet: EMPTY_PAPER_WALLET, failed: false };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { wallet: EMPTY_PAPER_WALLET, failed: true };
    }
    const candidate = parsed as Record<string, unknown>;
    if (
      !isLamportsString(candidate.balanceLamports) ||
      !Array.isArray(candidate.transactions) ||
      !candidate.transactions.every(isWalletTransaction)
    ) {
      return { wallet: EMPTY_PAPER_WALLET, failed: true };
    }
    return {
      wallet: {
        balanceLamports: candidate.balanceLamports,
        transactions: candidate.transactions.slice(0, MAX_WALLET_TRANSACTIONS),
      },
      failed: false,
    };
  } catch {
    return { wallet: EMPTY_PAPER_WALLET, failed: true };
  }
}

export async function readPaperWallet(
  store: PaperWalletStore
): Promise<{ wallet: PaperWallet; failed: boolean }> {
  try {
    return parseStoredPaperWallet(await store.getItem(PAPER_WALLET_STORAGE_KEY));
  } catch {
    return { wallet: EMPTY_PAPER_WALLET, failed: true };
  }
}

export async function savePaperWallet(
  store: PaperWalletStore,
  wallet: PaperWallet
): Promise<boolean> {
  try {
    await store.setItem(PAPER_WALLET_STORAGE_KEY, JSON.stringify(wallet));
    return true;
  } catch {
    return false;
  }
}
