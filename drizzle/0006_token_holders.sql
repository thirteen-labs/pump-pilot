-- Holder concentration captured from getTokenLargestAccounts with the
-- bonding-curve vault excluded (spec 0019 follow-up). Nullable: a null
-- holders_captured_at means concentration has not been captured yet.
-- top_holder_share_bps is the largest non-vault holder's share of total
-- supply in basis points; largest_accounts_returned is how many accounts
-- the RPC returned (cap 20), never a total holder count.
ALTER TABLE market_tokens
  ADD COLUMN IF NOT EXISTS top_holder_share_bps integer
    CHECK (top_holder_share_bps >= 0 AND top_holder_share_bps <= 10000),
  ADD COLUMN IF NOT EXISTS largest_accounts_returned integer
    CHECK (largest_accounts_returned >= 0 AND largest_accounts_returned <= 20),
  ADD COLUMN IF NOT EXISTS holders_captured_at timestamptz;
