import type { DashboardResponse } from './contracts';

export type HomeDashboardSection<T> =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'available'; asOf: string; data: T }
  | { status: 'stale'; asOf: string; data: T };

/** Section payload when one is held (fresh or retained-stale), else null. */
export function sectionData<T>(section: HomeDashboardSection<T>): T | null {
  return section.status === 'available' || section.status === 'stale' ? section.data : null;
}

/** Whether the section currently renders values (fresh or stale). */
export function sectionHasData<T>(section: HomeDashboardSection<T>): boolean {
  return section.status === 'available' || section.status === 'stale';
}

/** The section's own source timestamp when it holds values, else undefined. */
export function sectionAsOf<T>(section: HomeDashboardSection<T>): string | undefined {
  return section.status === 'available' || section.status === 'stale' ? section.asOf : undefined;
}

type WireSection<T> =
  | { status: 'available'; asOf: string; data: T }
  | { status: 'unavailable'; asOf: null; data: null };

function toClientSection<T>(wire: WireSection<T>): HomeDashboardSection<T> {
  return wire.status === 'available'
    ? { status: 'available', asOf: wire.asOf, data: wire.data }
    : { status: 'unavailable' };
}

function asStale<T>(section: HomeDashboardSection<T>): HomeDashboardSection<T> {
  return section.status === 'available' || section.status === 'stale'
    ? { status: 'stale', asOf: section.asOf, data: section.data }
    : { status: 'unavailable' };
}

function mergeSection<T>(
  previous: HomeDashboardSection<T>,
  wire: WireSection<T>,
): HomeDashboardSection<T> {
  if (wire.status === 'available') return toClientSection(wire);
  // A partial/unavailable section never erases a validated value: the
  // previous payload stays visible, marked stale (spec 0008 AC-6/AC-7).
  return asStale(previous);
}

/**
 * Merge one aggregate read into the in-memory snapshot (spec 0008
 * AC-7/AC-8). `null` wire means the request failed outright: every held
 * section becomes stale with its original `asOf`, sections never held
 * stay unavailable. Fresh available sections always replace held data.
 */
export function mergeDashboardSnapshot(
  previous: HomeDashboardModel | null,
  wire: DashboardResponse | null,
): HomeDashboardModel {
  if (!wire) {
    if (!previous) return HOME_DASHBOARD_UNAVAILABLE;
    return {
      account: asStale(previous.account),
      bot: asStale(previous.bot),
      positions: asStale(previous.positions),
      activity: asStale(previous.activity),
    };
  }
  return {
    account: mergeSection(previous?.account ?? { status: 'unavailable' }, wire.account),
    bot: mergeSection(previous?.bot ?? { status: 'unavailable' }, wire.bot),
    positions: mergeSection(previous?.positions ?? { status: 'unavailable' }, wire.positions),
    activity: mergeSection(previous?.activity ?? { status: 'unavailable' }, wire.activity),
  };
}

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
