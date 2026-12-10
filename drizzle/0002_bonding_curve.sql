-- Record each token's Pump.fun bonding-curve account (captured from the
-- CreateEvent at ingestion) so spot pricing can read its reserves live.
-- Nullable: rows ingested before this migration have no bonding curve and
-- report pricing as unavailable rather than guessing an address.
ALTER TABLE market_tokens
  ADD COLUMN IF NOT EXISTS bonding_curve text;
