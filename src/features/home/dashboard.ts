export type HomeDashboardSection<T> =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'available'; asOf: string; data: T };

export type HomeAccountPreview = {
  mode: 'paper' | 'live' | null;
  balanceSol: string | null;
  exposureSol: string | null;
  realizedPnlSol: string | null;
  unrealizedPnlSol: string | null;
  dailyLossSol: string | null;
};

export type HomeBotPreview = {
  state: string | null;
  emergencyStopState: string | null;
  activeStrategyCount: number | null;
};

export type HomePositionPreview = {
  normalizedMint: string;
  displayLabel: string;
  exposureSol: string | null;
  unrealizedPnlSol: string | null;
  valuationAsOf: string | null;
};

export type HomeActivityPreview = {
  eventId: string;
  eventType: string;
  tokenOrStrategyLabel: string;
  status: string;
  occurredAt: string;
};

export type HomeDashboardModel = {
  account: HomeDashboardSection<HomeAccountPreview>;
  bot: HomeDashboardSection<HomeBotPreview>;
  positions: HomeDashboardSection<{ items: HomePositionPreview[] }>;
  activity: HomeDashboardSection<{ items: HomeActivityPreview[] }>;
};

export const HOME_DASHBOARD_UNAVAILABLE: HomeDashboardModel = {
  account: { status: 'unavailable' },
  bot: { status: 'unavailable' },
  positions: { status: 'unavailable' },
  activity: { status: 'unavailable' },
};
