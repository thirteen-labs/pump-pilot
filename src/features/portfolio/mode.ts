export const PORTFOLIO_MODES = ['paper', 'live'] as const;

export type PortfolioMode = (typeof PORTFOLIO_MODES)[number];

export const DEFAULT_PORTFOLIO_MODE: PortfolioMode = 'paper';

export const PORTFOLIO_MODE_LABELS: Record<PortfolioMode, string> = {
  paper: 'Paper',
  live: 'Live',
};

/**
 * Copy for the Portfolio shell. Paper has an on-device wallet (see
 * wallet.ts); positions stay empty until paper trading exists, and Live
 * stays locked until authentication is connected — neither invents values.
 */
export const PORTFOLIO_MODE_COPY = {
  paper: {
    statusLabel: 'Paper mode',
    connectionLabel: 'On-device paper wallet',
    positionsTitle: 'No paper positions yet',
    positionsDescription:
      'Paper fills will appear here once paper trading is connected. Quantities, cost basis, and profit stay unknown until then.',
    activityTitle: 'No activity yet',
    activityDescription:
      'Deposits, withdrawals, fills, swaps, transfers, and fees will appear here once they happen.',
  },
  live: {
    statusLabel: 'Live locked',
    connectionLabel: 'Authentication required',
    lockedTitle: 'Live portfolio locked',
    lockedDescription:
      'Wallet tracking and live accounting need authentication before they can connect. Live tracking stays read only and never signs or submits transactions.',
  },
} as const;
