export const PORTFOLIO_MODES = ['paper', 'live'] as const;

export type PortfolioMode = (typeof PORTFOLIO_MODES)[number];

export const DEFAULT_PORTFOLIO_MODE: PortfolioMode = 'paper';

export const PORTFOLIO_MODE_LABELS: Record<PortfolioMode, string> = {
  paper: 'Paper',
  live: 'Live',
};

/**
 * Copy for the Portfolio shell. Paper has an on-device wallet (see
 * wallet.ts); Live tracks one read-only public wallet address once the
 * user is signed in (spec 0006) — neither invents values.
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
    statusLabel: 'Live wallet',
    connectionLabel: 'Read-only wallet tracking',
    lockedTitle: 'Live wallet locked',
    lockedDescription:
      'Sign in to track a public wallet address. Live tracking stays read only and never signs or submits transactions.',
  },
} as const;
