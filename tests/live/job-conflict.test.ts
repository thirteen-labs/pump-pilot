import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE } from '../../src/server/live/service';

describe('ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE', () => {
  it('matches the partial unique index predicate from migration 0007', () => {
    const query = new PgDialect().sqlToQuery(ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE);
    expect(query.sql).toContain('"portfolio_jobs"."dedupe_key"');
    expect(query.sql).toContain('IS NOT NULL');
    expect(query.sql).toContain('"portfolio_jobs"."status"');
    expect(query.sql).toContain("'queued', 'running', 'retry_wait'");
  });
});
