-- Watched wallets (spec 0020): per user tracked wallet entries, immutable
-- saved trades, completion snapshots, and the second portfolio_jobs subject.

CREATE TABLE IF NOT EXISTS tracked_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  wallet_address text NOT NULL,
  label text CHECK (label IS NULL OR length(label) <= 64),
  sync_state text NOT NULL DEFAULT 'queued'
    CHECK (sync_state IN ('queued', 'running', 'ready', 'incomplete', 'failed')),
  last_sync_requested_at timestamptz,
  last_resume_cursor text,
  last_resume_boundary text,
  last_synced_at timestamptz,
  last_head_signature text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, wallet_address)
);

CREATE INDEX IF NOT EXISTS tracked_wallets_owner_idx
  ON tracked_wallets (owner_user_id);

-- Re-runs against a database that already applied an earlier 0008 draft
-- add the resume boundary column the manual resume path needs.
ALTER TABLE tracked_wallets
  ADD COLUMN IF NOT EXISTS last_resume_boundary text;

CREATE TABLE IF NOT EXISTS tracked_wallet_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracked_wallet_id uuid NOT NULL REFERENCES tracked_wallets (id) ON DELETE CASCADE,
  signature text NOT NULL,
  entry_index integer NOT NULL CHECK (entry_index >= 0),
  source_fingerprint text NOT NULL,
  normalized_mint text NOT NULL,
  source_mint text,
  token_decimals integer NOT NULL CHECK (token_decimals >= 0 AND token_decimals <= 18),
  quantity_delta_atomic text NOT NULL CHECK (quantity_delta_atomic ~ '^-?[0-9]+$'),
  value_sol_lamports text CHECK (value_sol_lamports IS NULL OR value_sol_lamports ~ '^[0-9]+$'),
  swap_fee_lamports text CHECK (swap_fee_lamports IS NULL OR swap_fee_lamports ~ '^[0-9]+$'),
  basis_status text NOT NULL DEFAULT 'unknown'
    CHECK (basis_status IN ('known', 'partial', 'unknown', 'not_applicable')),
  activity_type text NOT NULL
    CHECK (activity_type IN ('buy', 'sell', 'transfer_in', 'transfer_out', 'network_fee', 'unknown')),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tracked_wallet_id, signature, entry_index)
);

CREATE INDEX IF NOT EXISTS tracked_wallet_trades_wallet_occurred_idx
  ON tracked_wallet_trades (tracked_wallet_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS tracked_wallet_metrics (
  tracked_wallet_id uuid PRIMARY KEY REFERENCES tracked_wallets (id) ON DELETE CASCADE,
  closed_trade_count integer NOT NULL DEFAULT 0 CHECK (closed_trade_count >= 0),
  total_trade_count integer NOT NULL DEFAULT 0 CHECK (total_trade_count >= 0),
  win_count integer NOT NULL DEFAULT 0 CHECK (win_count >= 0),
  loss_count integer NOT NULL DEFAULT 0 CHECK (loss_count >= 0),
  realized_known_lamports text CHECK (realized_known_lamports IS NULL OR realized_known_lamports ~ '^-?[0-9]+$'),
  basis_status text NOT NULL DEFAULT 'unknown'
    CHECK (basis_status IN ('known', 'partial', 'unknown')),
  average_hold_seconds integer CHECK (average_hold_seconds IS NULL OR average_hold_seconds >= 0),
  first_trade_at timestamptz,
  last_trade_at timestamptz,
  last_active_at timestamptz,
  eligible boolean NOT NULL DEFAULT false,
  history_incomplete boolean NOT NULL DEFAULT false,
  computed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE portfolio_jobs
  ALTER COLUMN portfolio_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS tracked_wallet_id uuid REFERENCES tracked_wallets (id) ON DELETE CASCADE;

ALTER TABLE portfolio_jobs
  DROP CONSTRAINT IF EXISTS portfolio_jobs_exactly_one_subject;
ALTER TABLE portfolio_jobs
  ADD CONSTRAINT portfolio_jobs_exactly_one_subject
  CHECK ((portfolio_id IS NOT NULL)::integer + (tracked_wallet_id IS NOT NULL)::integer = 1);

ALTER TABLE portfolio_audit_events
  ADD COLUMN IF NOT EXISTS tracked_wallet_id uuid REFERENCES tracked_wallets (id) ON DELETE SET NULL;

ALTER TABLE portfolio_audit_events
  DROP CONSTRAINT IF EXISTS portfolio_audit_events_event_type_check,
  DROP CONSTRAINT IF EXISTS portfolio_audit_event_type;
ALTER TABLE portfolio_audit_events
  ADD CONSTRAINT portfolio_audit_events_event_type_check
  CHECK (event_type IN (
    'wallet_address_set', 'sync_requested', 'portfolio_deleted',
    'tracked_wallet.added', 'tracked_wallet.sync_requested', 'tracked_wallet.deleted'
  ));
