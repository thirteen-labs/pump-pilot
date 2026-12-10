# 0004 · Market discovery worker

**Status**: Assumed
**Date**: 2026-12-07
**Authorized by**: user, during /develop

## Owed decision

The market discovery data model, Pump event decoding approach, worker recovery behavior, and server runtime have not been deliberated in an accepted feature spec.

## Assumption built on

* Keep this first slice read only and limited to Pump.fun token creation events.
* Use Solana HTTP RPC and decode the documented Pump CreateEvent Borsh layout locally. Poll transaction signatures and logs. Reject unsupported event layouts. Do not call third party market data services or fetch metadata URIs.
* Run the worker alongside the proposed Expo Server Node HTTP server. Treat the monolith design in spec 0003 as an assumption until it is ratified.
* Store normalized token records, deduplicated chain events, and the last processed signature in PostgreSQL through Drizzle. Use the transaction signature and program data event index as the stable event key, and the mint address as the token key.
* Start live ingestion from the current RPC head on first run. On later starts, recover events after the stored signature before handling live events. If that gap exceeds the safe recovery limit (10,000 signatures), jump the checkpoint to the current head and report the skipped count in the poll log instead of pausing forever; a checkpoint that has fallen out of RPC history still pauses ingestion.
* Keep transaction signing, token prices, risk scores, PumpSwap pool events, authentication, and client UI outside this slice.
* Require `DATABASE_URL` and `SOLANA_RPC_HTTP_URL` in the server environment. Do not place any of them in `EXPO_PUBLIC_` variables.
* Expose a read only paginated token list and token detail through the server API. No account data is returned.

## Code area

`src/server/`, `src/app/api/`, `src/features/market/`, `drizzle/`, `scripts/`, `tests/market/`, `package.json`, and the Market discovery worker row in `docs/scope/market.md`.

## Requirements

* A new Pump.fun token reaches PostgreSQL once.
* Malformed RPC or Pump event data is rejected.
* A worker restart does not incorrectly replay completed events.

## Ratify

This decision was recorded by /develop, not deliberated. Run `/architect market discovery worker` to deliberate and ratify it. Until then it stays flagged as an owed decision; it does not block marking the feature done.
