-- Assisted live order reconciliation (spec 0021): the client reports the
-- signature after the wallet sends; a worker polls its on-chain status
-- until it reaches a terminal state. Signatures are unique; recording is
-- idempotent per signature and owner scoped.

CREATE TABLE IF NOT EXISTS live_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('jupiter', 'pump')),
  signature text NOT NULL UNIQUE,
  request_id text,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'confirmed', 'failed', 'unknown')),
  error_message text,
  slot bigint,
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS live_orders_owner_created_idx
  ON live_orders (owner_user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS live_orders_status_idx
  ON live_orders (status);
