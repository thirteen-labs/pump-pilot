import { z } from 'zod';

import {
  deriveAssociatedTokenAddress,
  TOKEN_2022_PROGRAM_ADDRESS,
  TOKEN_PROGRAM_ADDRESS,
} from './pump-pda';

/**
 * Mint risk facts captured from the parsed SPL mint account at ingestion
 * (spec 0019). A null authority here means the authority was revoked; the
 * row's riskCapturedAt distinguishes that from "not captured yet".
 */
export type TokenRiskData = {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  supplyAtomic: string;
};

const mintInfoSchema = z.object({
  mintAuthority: z.string().min(32).max(44).nullable(),
  freezeAuthority: z.string().min(32).max(44).nullable(),
  supply: z.string().regex(/^\d+$/),
});

/** One entry from `getTokenLargestAccounts`, amounts in atomic units. */
export type LargestTokenAccount = {
  address: string;
  amountAtomic: string;
};

/**
 * Holder concentration facts derived from the largest-accounts list with
 * the bonding-curve vault excluded. `topHolderShareBps` is the largest
 * remaining holder's share of total supply in basis points (1/100 of a
 * percent), floored. `largestAccountsReturned` is how many accounts the
 * RPC returned (capped at 20 by Solana RPC) — it is NOT a holder count.
 */
export type HolderConcentrationData = {
  topHolderShareBps: number;
  largestAccountsReturned: number;
  vaultExcluded: boolean;
};

/**
 * Candidate vault token-account addresses for a bonding curve: its
 * associated token accounts under both the Token-2022 and classic SPL
 * Token programs. Pump.fun vaults are Token-2022 ATAs (verified on
 * chain 2026-12-11, `work/probe-holder-vault.ts`: the derived address
 * was present in the largest-accounts list for 5/5 sampled tokens);
 * the classic derivation is included so an older classic-token mint
 * cannot slip its vault into the concentration math. Exclusion is by
 * address only — vault balance does not equal the curve's
 * real-reserve field, so amounts are never used to identify the vault.
 */
export function bondingCurveVaultAddresses(bondingCurve: string, mint: string): string[] {
  return [
    deriveAssociatedTokenAddress(bondingCurve, mint, TOKEN_2022_PROGRAM_ADDRESS),
    deriveAssociatedTokenAddress(bondingCurve, mint, TOKEN_PROGRAM_ADDRESS),
  ];
}

const largestAccountSchema = z.object({
  address: z.string().min(32).max(44),
  amountAtomic: z.string().regex(/^\d+$/),
});

/**
 * Computes holder concentration from a largest-accounts list, excluding
 * the vault candidates. Returns null for unreadable input (bad supply,
 * malformed entries) so capture can be skipped instead of guessed.
 * The share is clamped at 100% if the RPC ever reports a holder above
 * the captured supply.
 */
export function parseHolderConcentration(
  accounts: readonly LargestTokenAccount[],
  excludedAddresses: readonly string[],
  supplyAtomic: string,
): HolderConcentrationData | null {
  if (!/^\d+$/.test(supplyAtomic)) return null;
  const supply = BigInt(supplyAtomic);
  if (supply <= 0n) return null;

  const parsed = z.array(largestAccountSchema).safeParse(accounts);
  if (!parsed.success) return null;

  const excluded = new Set(excludedAddresses);
  let vaultExcluded = false;
  let topAmount = 0n;
  for (const account of parsed.data) {
    if (excluded.has(account.address)) {
      vaultExcluded = true;
      continue;
    }
    const amount = BigInt(account.amountAtomic);
    if (amount > topAmount) topAmount = amount;
  }

  const shareBps = (topAmount * 10_000n) / supply;
  return {
    topHolderShareBps: shareBps > 10_000n ? 10_000 : Number(shareBps),
    largestAccountsReturned: parsed.data.length,
    vaultExcluded,
  };
}

/**
 * Validate the parsed info of a mint account into capture fields. Returns
 * null for anything unreadable so ingestion can commit the token without
 * risk data instead of guessing values.
 */
export function parseTokenRiskData(info: unknown): TokenRiskData | null {
  const parsed = mintInfoSchema.safeParse(info);
  if (!parsed.success) return null;
  return {
    mintAuthority: parsed.data.mintAuthority,
    freezeAuthority: parsed.data.freezeAuthority,
    supplyAtomic: parsed.data.supply,
  };
}
