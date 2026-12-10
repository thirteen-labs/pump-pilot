import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useHydrated } from '@/hooks/use-hydrated';

import {
  EMPTY_PAPER_WALLET,
  PAPER_WALLET_READ_ERROR,
  PAPER_WALLET_SAVE_ERROR,
  applyWalletTransaction,
  parseSolToLamports,
  readPaperWallet,
  savePaperWallet,
  type PaperWallet,
  type WalletDirection,
} from './wallet';
import { paperWalletStore } from './wallet-storage';

export type UsePaperWallet = {
  wallet: PaperWallet;
  ready: boolean;
  isSaving: boolean;
  readError: string | null;
  /** Applies a deposit/withdrawal from a SOL amount string. Returns an error message, or null on success. */
  transact: (direction: WalletDirection, amountSol: string) => Promise<string | null>;
};

/**
 * Loads the on-device paper wallet once hydrated, and only commits a
 * transaction to state after it has been saved — a failed save leaves
 * the displayed balance unchanged.
 */
export function usePaperWallet(): UsePaperWallet {
  const hydrated = useHydrated();
  const [wallet, setWallet] = useState<PaperWallet>(EMPTY_PAPER_WALLET);
  const [ready, setReady] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    let active = true;
    void readPaperWallet(paperWalletStore).then((result) => {
      if (!active) {
        return;
      }
      setWallet(result.wallet);
      setReadError(result.failed ? PAPER_WALLET_READ_ERROR : null);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [hydrated]);

  const transact = useCallback(
    async (direction: WalletDirection, amountSol: string): Promise<string | null> => {
      if (savingRef.current) {
        return 'Please wait for the previous transaction to finish.';
      }

      const parsed = parseSolToLamports(amountSol);
      if (!parsed.ok) {
        return parsed.error;
      }

      const result = applyWalletTransaction(wallet, direction, parsed.lamports, {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        occurredAt: new Date().toISOString(),
      });
      if (!result.ok) {
        return result.error;
      }

      savingRef.current = true;
      setIsSaving(true);
      try {
        const saved = await savePaperWallet(paperWalletStore, result.wallet);
        if (!saved) {
          return PAPER_WALLET_SAVE_ERROR;
        }
        setWallet(result.wallet);
        setReadError(null);
        return null;
      } finally {
        savingRef.current = false;
        setIsSaving(false);
      }
    },
    [wallet]
  );

  return useMemo(
    () => ({ wallet, ready, isSaving, readError, transact }),
    [wallet, ready, isSaving, readError, transact]
  );
}
