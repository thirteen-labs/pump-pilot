# 0019. Token risk capture at ingestion

**Date**: 2026-12-11
**Status**: In Progress

## Summary

The worker now records each new token's mint authority, freeze authority, and total supply from the parsed SPL mint account, and token detail turns those facts into plain signals. Holder concentration over the largest accounts, excluding the bonding-curve vault (derivation verified on chain), is captured too and shown as the largest holder's share at capture time. True holder counts stay labeled unknown, for the honest reason documented below.

## Context

Spec 0015 shipped explainable discovery signals over stored fields only, and left mint and freeze authority, holders, and liquidity as unknown with a follow up to capture them in the worker before any weighted score could exist. Feature #9 needs that data before scoring or hard rejection rules can be designed without inventing values.

Two candidate holder sources were checked against what the configured free Solana RPC can actually provide:

- `getTokenLargestAccounts` returns the twenty largest token accounts. On a Pump.fun launch the bonding curve vault is the largest holder by design, so raw concentration from this list would read as a whale warning on almost every token. Excluding the vault means deriving its associated token account and proving the derivation on chain first. That is doable work, but it is its own verified step, not a guess to bake into ingestion.
- A true holder count means enumerating every token account for the mint. Standard RPC cannot do that cheaply per token, and worker ingestion at Pump.fun volume would fall behind. That belongs to an indexer decision, not to this capture step.

Authorities and supply have neither problem: one parsed mint read per new token, exact values, no interpretation needed at capture time.

## Requirements

- **AC1**: On commit, each newly ingested token row stores `mint_authority`, `freeze_authority`, `supply_atomic`, and `risk_captured_at` from one parsed mint account read (migration `0004_token_risk_capture.sql`, all nullable). A null authority with `risk_captured_at` set means the authority was revoked. A null `risk_captured_at` means capture has not happened yet. The two cases never share a display meaning.
- **AC2**: A failed or unreadable risk read never blocks or rolls back token ingestion. The token commits with capture fields null, the failure is logged as a structured event, and the backfill script can fill the row later.
- **AC3**: `npm run db:backfill-token-risk` fills missing captures for rows ingested before this spec, following the bonding curve backfill pattern, with a `--dry-run` mode. Safe to re-run.
- **AC4**: Token detail signals show mint authority revoked as present and retained as a caution, freeze authority retained as a caution and revoked as present. Uncaptured rows show unknown with a not captured yet explanation. Holders and liquidity stay unknown with reasons that name the actual blocker, per spec 0015 honesty rules. No aggregate score or verdict is added by this spec.
- **AC5**: The shared `MarketToken` contract carries the new fields as nullable values so older rows and cached responses stay valid.

## Decision

Capture authorities and supply at ingestion through one `getTokenRiskData` RPC method on the existing client, enriched inside the worker poll before commit, failures tolerated. Pure parsing and validation live in `src/server/market/risk-capture.ts` so tests use fixtures, matching the pricing module pattern. Holder concentration and counts are deferred to a follow up that first verifies bonding curve vault exclusion on chain, and counts to an indexer decision. Weighted scoring and hard rejection rules remain future design work on top of this data.

## Follow-up

- [x] Verify bonding curve vault token account derivation on chain, then capture holder concentration excluding the vault (2026-12-11): Pump.fun vaults are Token-2022 ATAs of the bonding curve; the derived address was present in `getTokenLargestAccounts` for 5/5 sampled tokens (`work/probe-holder-vault.ts`), while its balance does NOT equal the curve real-reserve field, so exclusion is by address only. Capture (migration `0006_token_holders.sql`) stores top-holder share bps + accounts returned, excludes both Token-2022 and classic ATAs, and backfilled legacy rows 8/8. Token detail signals report the share at capture.
- [ ] Decide holder counts via indexer or scheduled enumeration, with cost limits stated. RPC caps largest accounts at 20, so no count is claimed.
- [ ] Design the weighted score and hard rejection rules for feature #9 on captured data. Authorities and concentration alone do not justify a numeric score.
- [x] Backfill applies to pre capture rows; run it when RPC quota allows. (Run 2026-12-11: authorities 8/8 earlier, holders 8/8 via `npm run db:backfill-token-risk`.)
