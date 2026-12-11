import {
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
  type ActivityEvent,
} from '../../features/status/contracts';

/**
 * Pure merged-activity helpers (spec 0011): stable cross-source ordering
 * and the opaque multi-source page cursor. Kept free of database imports
 * so the ordering/paging rules are unit-testable with plain event rows.
 *
 * Merge order: `occurredAt` descending, then category ascending, then
 * stable event id ascending — deterministic across pages and sources.
 */
export function compareActivityEvents(a: ActivityEvent, b: ActivityEvent): number {
  const timeDelta = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
  if (timeDelta !== 0) return timeDelta;
  if (a.category !== b.category) return a.category < b.category ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

export function mergeActivityEvents(events: ActivityEvent[], limit: number): ActivityEvent[] {
  return [...events].sort(compareActivityEvents).slice(0, limit);
}

/** Categories with a live source today; the rest stay unavailable in `sources`. */
export const AVAILABLE_ACTIVITY_CATEGORIES: ActivityCategory[] = ['cash', 'execution'];

/** Effective source set for a request: requested ∩ available, sorted, deduped. */
export function effectiveActivityTypes(
  requested?: readonly ActivityCategory[],
): ActivityCategory[] {
  const wanted = requested ?? AVAILABLE_ACTIVITY_CATEGORIES;
  return AVAILABLE_ACTIVITY_CATEGORIES.filter((category) => wanted.includes(category)).sort();
}

export interface ActivitySourceCursor {
  occurredAt: string;
  id: string;
}

export interface ActivityCursorState {
  /** The exact requested filter this cursor was minted under. */
  types: ActivityCategory[];
  execution: ActivitySourceCursor | null;
  cash: ActivitySourceCursor | null;
}

export class ActivityCursorInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ActivityCursorInvalidError';
  }
}

const CURSOR_MESSAGE = 'The activity page cursor is invalid.';

function isSourceCursor(value: unknown): value is ActivitySourceCursor {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { occurredAt?: unknown; id?: unknown };
  return (
    typeof candidate.occurredAt === 'string' &&
    Number.isFinite(Date.parse(candidate.occurredAt)) &&
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    candidate.id.length <= 128
  );
}

export function encodeActivityCursor(state: ActivityCursorState): string {
  return Buffer.from(JSON.stringify(state), 'utf8').toString('base64url');
}

export function decodeActivityCursor(cursor: string): ActivityCursorState {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      types?: unknown;
      execution?: unknown;
      cash?: unknown;
    };
    if (
      !Array.isArray(value.types) ||
      value.types.some(
        (entry) => typeof entry !== 'string' || !ACTIVITY_CATEGORIES.includes(entry as ActivityCategory),
      )
    ) {
      throw new Error('bad types');
    }
    const execution = value.execution ?? null;
    const cash = value.cash ?? null;
    if (execution !== null && !isSourceCursor(execution)) throw new Error('bad execution cursor');
    if (cash !== null && !isSourceCursor(cash)) throw new Error('bad cash cursor');
    return {
      types: value.types as ActivityCategory[],
      execution,
      cash,
    };
  } catch {
    throw new ActivityCursorInvalidError(CURSOR_MESSAGE);
  }
}

/** A cursor is only valid under the exact filter it was minted for (spec 0011). */
export function activityCursorMatchesTypes(
  state: ActivityCursorState,
  requested: readonly ActivityCategory[],
): boolean {
  const a = [...state.types].sort();
  const b = [...requested].sort();
  return a.length === b.length && a.every((entry, index) => entry === b[index]);
}
