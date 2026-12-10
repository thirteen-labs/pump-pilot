# 0016. Bonding-curve spot pricing and creator history

**Date**: 2026-12-10
**Status**: In Progress

## Summary

Newly discovered tokens now record their Pump.fun bonding-curve account, captured from the CreateEvent at ingestion. A new read-only price endpoint reports a live spot estimate from that account's virtual reserves, token detail shows spot price and creator history, and Paper Preview quotes and executes locally at the spot estimate.

## Context

Features #9, #10, #14/#15/#33 and #20 all needed a token price source; until now none existed, so quotes were honestly unavailable and a weighted score would have been invented. Empirically decoding a live create transaction (`work/probe-bonding.mjs`) showed the CreateEvent payload carries the bonding-curve public key immediately after the mint, and that account (owned by the Pump program, 206 bytes, launch virtual reserves 1.073e15 token atomic / 30.000000006 SOL) exposes reserves at fixed u64 offsets 8 and 16. Mint decimals read from the parsed SPL mint account (6 for Pump.fun tokens).

## Requirements

- **AC-1**: The worker stores `bonding_curve` for every newly ingested token (migration 0002, nullable). Rows ingested before capture stay null and report pricing as unavailable — never a guessed address.
- **AC-2**: `GET /api/tokens/:mint/price` returns `status: 'fresh'` with SOL-per-token (truncated 12-decimal string), mint decimals, both virtual reserves, and `observedAt` only when the account is owned by the Pump program, decimals are readable, reserves are positive, and the curve has not completed. A completed curve returns `status: 'completed'` (spot null; decimals and zeroed reserves reported as observed). No-curve/unreadable cases return HTTP 200 `status: 'unavailable'` with null values; an RPC outage returns 503 so clients can distinguish "no price" from "check failed".
- **AC-3**: The price route is rate limited per caller (burst 10, refill 30/min), like the status endpoint, because each check costs two RPC calls.
- **AC-4**: `GET /api/tokens?creator=<address>` returns that creator's newest discovered tokens plus an exact `totalCount`; token detail renders creator history (signal + tappable list) from it. History covers the discovered set only and says so.
- **AC-5**: Paper Preview quotes at the observed spot ratio (60s quote TTL) and, on confirm, executes locally through the FIFO paper ledger at that estimate with zero swap fee. The UI states the spot-estimate/zero-fee model explicitly; nothing is signed or submitted on-chain.
- **AC-6**: The market worker heartbeats its checkpoint row every successful poll (feature #25); the status probe reads `operational` within a 2-minute freshness window (covers the maximum 60s poll interval), `degraded` when stale, `unknown` when no row exists.

## Decision

Spot price is the virtual-reserve ratio — the bonding curve's own marginal price. It is an estimate for display and paper quoting, not a guaranteed exit quote: real swaps move the curve and charge fees (feature #20 routing remains undecided). Display strings truncate, never round. Pure pricing math lives in `src/server/market/pricing.ts`; client-side quote estimates over the validated price payload live in `src/features/market/price.ts`; both are unit-tested, including the exact launch reserves observed on-chain.

## Follow-up

- [x] Backfill bonding curves for pre-0002 rows. The PDA derivation (`["bonding-curve", mint]`, bump search with Ed25519 off-curve check, `src/server/market/pump-pda.ts`) was first verified to reproduce STARSHIP's CreateEvent curve, then `npm run db:backfill-bonding-curves` derived, RPC-verified (Pump owner + readable reserves), and wrote curves for legacy rows. Dry-run supported; safe to re-run.
- [x] Detect curve completion/graduation so migrated tokens stop reporting a bonding-curve spot price. The `complete` bool lives at account offset 48 (verified 2026-12-10: all 52 sampled zero-real-reserve curves had it set with reserves zeroed; active curves have it clear). The price endpoint now returns `status: 'completed'` (spot null, decimals/reserves reported as observed), token detail shows a "Graduated" state, and Paper Preview blocks with a graduation-specific reason. Estimators already reject non-`fresh` payloads.
- [ ] Model real Pump.fun swap fees and price impact (feature #20) before paper fills claim realism.
- [ ] Consider storing periodic reserve snapshots if price history is ever needed; the endpoint is live-only today.
