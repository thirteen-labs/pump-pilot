-- Server-side paper portfolios, orders, and the immutable accounting
-- ledger (spec 0018, building on spec 0006 Option 2). Positions and
-- balances are derived from portfolio_ledger_entries, never stored.
-- Amounts are exact integer decimal strings (lamports / atomic units),
-- matching the existing market schema convention.

CREATE TABLE IF NOT EXISTS portfolios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('paper', 'live')),
  wallet_address text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, mode),
  CHECK (mode <> 'paper' OR wallet_address IS NULL)
);

CREATE TABLE IF NOT EXISTS paper_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios (id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  mint text NOT NULL,
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  requested_sol_lamports text,
  requested_token_atomic text,
  token_quantity_atomic text NOT NULL,
  token_decimals integer NOT NULL CHECK (token_decimals >= 0 AND token_decimals <= 18),
  gross_sol_lamports text NOT NULL,
  swap_fee_lamports text NOT NULL DEFAULT '0',
  spot_sol_per_token text,
  virtual_sol_lamports text,
  virtual_token_atomic text,
  bonding_curve text,
  status text NOT NULL CHECK (status = 'filled'),
  fingerprint text NOT NULL,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (portfolio_id, idempotency_key),
  CHECK (
    (side = 'buy' AND requested_sol_lamports IS NOT NULL AND requested_token_atomic IS NULL)
    OR (side = 'sell' AND requested_token_atomic IS NOT NULL AND requested_sol_lamports IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS portfolio_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios (id) ON DELETE CASCADE,
  source_kind text NOT NULL CHECK (source_kind IN ('paper_fill', 'paper_cash')),
  source_key text NOT NULL,
  entry_index integer NOT NULL CHECK (entry_index >= 0),
  source_fingerprint text NOT NULL,
  activity_type text NOT NULL
    CHECK (activity_type IN ('buy', 'sell', 'cash_deposit', 'cash_withdrawal')),
  normalized_mint text NOT NULL,
  token_decimals integer NOT NULL CHECK (token_decimals >= 0 AND token_decimals <= 18),
  quantity_delta_atomic text NOT NULL CHECK (quantity_delta_atomic ~ '^-?[0-9]+$'),
  value_sol_lamports text CHECK (value_sol_lamports IS NULL OR value_sol_lamports ~ '^[0-9]+$'),
  swap_fee_lamports text CHECK (swap_fee_lamports IS NULL OR swap_fee_lamports ~ '^[0-9]+$'),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (portfolio_id, source_kind, source_key, entry_index)
);

CREATE INDEX IF NOT EXISTS portfolio_ledger_portfolio_occurred_idx
  ON portfolio_ledger_entries (portfolio_id, occurred_at, source_key, entry_index);

CREATE INDEX IF NOT EXISTS paper_orders_portfolio_occurred_idx
  ON paper_orders (portfolio_id, occurred_at DESC, id DESC);
