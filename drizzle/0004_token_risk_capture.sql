-- Record mint/freeze authority state and total supply at ingestion (spec
-- 0019) so token detail signals can report real risk facts instead of
-- unknowns. Nullable: a null authority with risk_captured_at set means the
-- authority was revoked; a null risk_captured_at means capture has not
-- happened yet for that row.
ALTER TABLE market_tokens
  ADD COLUMN IF NOT EXISTS mint_authority text,
  ADD COLUMN IF NOT EXISTS freeze_authority text,
  ADD COLUMN IF NOT EXISTS supply_atomic text,
  ADD COLUMN IF NOT EXISTS risk_captured_at timestamptz;
