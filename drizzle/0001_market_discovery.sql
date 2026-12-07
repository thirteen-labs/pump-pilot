CREATE TABLE IF NOT EXISTS market_tokens (
  mint text PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  symbol text NOT NULL CHECK (length(trim(symbol)) > 0),
  creator text NOT NULL,
  metadata_uri text NOT NULL,
  created_at_seconds text NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  first_seen_slot bigint NOT NULL CHECK (first_seen_slot >= 0)
);

CREATE INDEX IF NOT EXISTS market_tokens_first_seen_mint_idx
  ON market_tokens (first_seen_at DESC, mint DESC);

CREATE TABLE IF NOT EXISTS market_events (
  signature text NOT NULL,
  event_index integer NOT NULL CHECK (event_index >= 0),
  mint text NOT NULL REFERENCES market_tokens (mint),
  slot bigint NOT NULL CHECK (slot >= 0),
  event_type text NOT NULL CHECK (event_type = 'token.created'),
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (signature, event_index)
);

CREATE INDEX IF NOT EXISTS market_events_mint_slot_idx
  ON market_events (mint, slot DESC);

CREATE TABLE IF NOT EXISTS worker_checkpoints (
  worker_id text PRIMARY KEY,
  last_signature text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
