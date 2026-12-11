-- Live wallet tracking (spec 0006 step 5): sync state on portfolios,
-- live_chain ledger entries with source mints, durable sync jobs, and
-- minimal audit events (wallet addresses are never stored there).

ALTER TABLE portfolios
  ADD COLUMN IF NOT EXISTS lifecycle_state text NOT NULL DEFAULT 'active'
    CHECK (lifecycle_state IN ('active', 'deleting')),
  ADD COLUMN IF NOT EXISTS sync_state text NOT NULL DEFAULT 'not_started'
    CHECK (sync_state IN ('not_started', 'queued', 'running', 'ready', 'incomplete', 'failed')),
  ADD COLUMN IF NOT EXISTS last_sync_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_head_signature text,
  ADD COLUMN IF NOT EXISTS last_resume_cursor text;

ALTER TABLE portfolio_ledger_entries
  ADD COLUMN IF NOT EXISTS source_mint text;

ALTER TABLE portfolio_ledger_entries
  DROP CONSTRAINT IF EXISTS portfolio_ledger_entries_source_kind_check,
  DROP CONSTRAINT IF EXISTS portfolio_ledger_source_kind;
ALTER TABLE portfolio_ledger_entries
  ADD CONSTRAINT portfolio_ledger_entries_source_kind_check
  CHECK (source_kind IN ('paper_fill', 'paper_cash', 'live_chain'));

ALTER TABLE portfolio_ledger_entries
  DROP CONSTRAINT IF EXISTS portfolio_ledger_entries_activity_type_check,
  DROP CONSTRAINT IF EXISTS portfolio_ledger_activity_type;
ALTER TABLE portfolio_ledger_entries
  ADD CONSTRAINT portfolio_ledger_entries_activity_type_check
  CHECK (activity_type IN (
    'buy', 'sell', 'cash_deposit', 'cash_withdrawal',
    'transfer_in', 'transfer_out', 'network_fee', 'unknown', 'correction'
  ));

CREATE TABLE IF NOT EXISTS portfolio_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios (id) ON DELETE CASCADE,
  job_type text NOT NULL CHECK (job_type = 'live_sync'),
  dedupe_key text,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'retry_wait', 'completed', 'failed')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  payload jsonb,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS portfolio_jobs_active_dedupe_uidx
  ON portfolio_jobs (dedupe_key)
  WHERE dedupe_key IS NOT NULL AND status IN ('queued', 'running', 'retry_wait');

CREATE INDEX IF NOT EXISTS portfolio_jobs_claim_idx
  ON portfolio_jobs (status, available_at, created_at);

CREATE TABLE IF NOT EXISTS portfolio_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  portfolio_id uuid REFERENCES portfolios (id) ON DELETE SET NULL,
  event_type text NOT NULL
    CHECK (event_type IN ('wallet_address_set', 'sync_requested', 'portfolio_deleted')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS portfolio_audit_created_idx
  ON portfolio_audit_events (created_at);

CREATE INDEX IF NOT EXISTS portfolio_audit_owner_created_idx
  ON portfolio_audit_events (owner_user_id, created_at DESC);
