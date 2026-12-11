import { z } from 'zod';

import { ACTIVITY_CATEGORIES, type ActivityCategory } from '@/features/status/contracts';
import { authError, callerKey, requireSession } from '@/server/auth/http';
import { getDatabase } from '@/server/database/client';
import { statusRateLimiter } from '@/server/status/rate-limit';
import { createStatusActivityService } from '@/server/status/activity';
import { ActivityCursorInvalidError } from '@/server/status/activity-feed';

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(25),
  types: z.string().max(200).optional(),
  cursor: z.string().max(1024).optional(),
});

/**
 * `GET /api/status/activity` — the signed-in user's merged Activity feed
 * (spec 0011 AC-5/AC-6): paper executions and cash movements from their
 * own ledger, cursor-paged, with per-category source states. Signal,
 * risk-event, and service-incident categories report `unavailable`
 * until their owning contracts exist. A source failure returns 200 with
 * that source marked unavailable; other sources stay visible.
 */
export async function GET(request: Request): Promise<Response> {
  const key = callerKey(request);
  const nowMs = Date.now();
  if (!statusRateLimiter.allow(key, nowMs)) {
    return authError(429, 'RATE_LIMITED', 'Activity requests are limited. Please wait and try again.', {
      'Retry-After': String(statusRateLimiter.retryAfterSeconds(key, nowMs)),
    });
  }

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const url = new URL(request.url);
  const query = querySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    types: url.searchParams.get('types') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
  });
  if (!query.success) {
    return authError(400, 'INVALID_QUERY', 'The activity query is invalid.');
  }

  let types: ActivityCategory[] | undefined;
  if (query.data.types) {
    const entries = query.data.types.split(',').map((entry) => entry.trim()).filter(Boolean);
    if (entries.some((entry) => !ACTIVITY_CATEGORIES.includes(entry as ActivityCategory))) {
      return authError(400, 'INVALID_QUERY', 'The activity category filter is invalid.');
    }
    types = entries as ActivityCategory[];
  }

  try {
    const { db } = getDatabase();
    const page = await createStatusActivityService({ db }).getActivity(session.session.userId, {
      limit: query.data.limit,
      types,
      cursor: query.data.cursor,
    });
    return Response.json(page);
  } catch (error) {
    if (error instanceof ActivityCursorInvalidError) {
      return authError(400, 'INVALID_CURSOR', error.message);
    }
    console.error(JSON.stringify({
      level: 'error',
      event: 'status.activity.failed',
      errorName: error instanceof Error ? error.name : 'UnknownError',
    }));
    return authError(503, 'ACTIVITY_UNAVAILABLE', 'Activity is temporarily unavailable.');
  }
}
