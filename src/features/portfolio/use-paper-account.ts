import { useCallback, useEffect, useMemo, useState } from 'react';

import { useHydrated } from '@/hooks/use-hydrated';

import { paperLedgerStore } from './ledger-storage';
import {
  EMPTY_PAPER_LEDGER,
  applyPaperFill,
  derivePositions,
  readPaperLedger,
  savePaperLedger,
  type PaperFill,
  type PaperLedger,
  type PaperPosition,
} from './paper-ledger';
import { usePaperWallet, type UsePaperWallet } from './use-paper-wallet';
import { formatLamportsToSol } from './wallet';

export const PAPER_LEDGER_READ_ERROR =
  'Could not load your paper trading history. Starting with no recorded trades.';
export const PAPER_LEDGER_SAVE_ERROR =
  'Could not save this paper trade. Your balance and positions were not changed.';

export type ConfirmedFillInput = Omit<PaperFill, 'id' | 'occurredAt'> & {
  /** Optional stable id so a retry of the same fill stays idempotent. */
  id?: string;
};

export type UsePaperAccount = UsePaperWallet & {
  ledger: PaperLedger;
  positions: PaperPosition[];
  ledgerReady: boolean;
  ledgerReadError: string | null;
  /**
   * Record a caller-confirmed fill: moves paper SOL in the wallet and
   * appends the fill to the ledger. The ledger is saved first and rolled
   * back if the wallet update fails, so a failed trade changes neither.
   * Returns an error message, or null on success.
   */
  executeConfirmedFill: (input: ConfirmedFillInput) => Promise<string | null>;
};

/**
 * Combines the on-device paper wallet and ledger into one paper account.
 * Executions require a caller-supplied confirmed fill (a real quote
 * source does not exist yet); this hook never invents prices.
 */
export function usePaperAccount(): UsePaperAccount {
  const paperWallet = usePaperWallet();
  const hydrated = useHydrated();
  const [ledger, setLedger] = useState<PaperLedger>(EMPTY_PAPER_LEDGER);
  const [ledgerReady, setLedgerReady] = useState(false);
  const [ledgerReadError, setLedgerReadError] = useState<string | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    void readPaperLedger(paperLedgerStore).then((result) => {
      if (!active) return;
      setLedger(result.ledger);
      setLedgerReadError(result.failed ? PAPER_LEDGER_READ_ERROR : null);
      setLedgerReady(true);
    });
    return () => {
      active = false;
    };
  }, [hydrated]);

  const executeConfirmedFill = useCallback(
    async (input: ConfirmedFillInput): Promise<string | null> => {
      if (!ledgerReady || !paperWallet.ready) {
        return 'Your paper account is still loading. Try again in a moment.';
      }
      if (paperWallet.isSaving) {
        return 'Please wait for the previous transaction to finish.';
      }

      const fill: PaperFill = {
        ...input,
        id:
          input.id ??
          `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        occurredAt: new Date().toISOString(),
      };

      const applied = applyPaperFill(ledger, fill);
      if (!applied.ok) return applied.error;
      if (applied.duplicate) return null; // retry of a recorded fill: no-op

      const saved = await savePaperLedger(paperLedgerStore, applied.ledger);
      if (!saved) return PAPER_LEDGER_SAVE_ERROR;
      setLedger(applied.ledger);

      const gross = BigInt(fill.grossSolLamports);
      const fee = BigInt(fill.swapFeeLamports);
      const solToMove = fill.side === 'buy' ? gross + fee : gross - fee;

      if (solToMove > 0n) {
        const walletError = await paperWallet.transact(
          fill.side === 'buy' ? 'withdraw' : 'deposit',
          formatLamportsToSol(solToMove),
        );
        if (walletError) {
          // Roll the ledger back so neither balance nor positions change.
          const rolledBack = await savePaperLedger(paperLedgerStore, ledger);
          if (rolledBack) setLedger(ledger);
          return walletError;
        }
      }
      return null;
    },
    [ledger, ledgerReady, paperWallet],
  );

  const positions = useMemo(() => derivePositions(ledger.fills), [ledger]);

  return useMemo(
    () => ({
      ...paperWallet,
      ledger,
      positions,
      ledgerReady,
      ledgerReadError,
      executeConfirmedFill,
    }),
    [paperWallet, ledger, positions, ledgerReady, ledgerReadError, executeConfirmedFill],
  );
}
