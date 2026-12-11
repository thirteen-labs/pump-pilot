# Partial-feature completion pass — 2026-12-11

## Inventory (from scope docs + code inspection)

Partially built, code-completable this session:

- **#22 Dashboard** (`docs/scope/product.md`): layout built; authenticated aggregate,
  refresh/snapshot handling owed. Server paper account/orders now exist as sources.
- **#32 Status center**: Server/Network built; Activity was orders-only (latest 5,
  no filters/paging/detail/cash). Spec 0011 wants `/api/status/activity`.
- **#33 Paper order preview** + paper wiring review (`docs/reviews/2026-12-11-main-paper-wiring.md`):
  quote expiry not shown/enforced in UI, ambiguous outcomes not surfaced, quote
  survives venue flip, cash key single-slot.
- **#15 Portfolio**: signed-in Activity omits cash movements (no cash-history read).
- **#2 Tooling**: CI exists (lint+typecheck) but does not run the logic tests.

Pre-existing uncommitted work found on arrival: `src/features/portfolio/server-client.ts`
cash-key Map + `isAmbiguousPaperError` + caller updated in `portfolio.tsx`, but its
test (`tests/paper/server-client.test.ts:206`) still uses the old `clear()` API —
baseline was 203/204 tests + 1 tsc error. Preserved and completed here.

Not completable this session (no architecture decision / device / external service):

- #9 weighted score (true holder counts need an indexer decision, spec 0019).
- #34 alerts inbox/push (designed, not built; push needs dev-build verification).
- #35 AI Bot shell beyond placeholder (#12/#13/#16/#17 undecided).
- #10, #11, #12, #13, #16–#21, #23, #24, #27 (needs a decision).
- #1/#6/#26 device/emulator verification items; #25 backup/restore procedures.

## Plan

1. Fix the broken cash-key test; add `isAmbiguousPaperError` tests.
2. Contracts: paper cash page, status activity page, dashboard response (Zod, shared).
3. Server: `listCashMovements` + `GET /api/paper/cash`; `GET /api/status/activity`
   merged feed (executions + cash available, signals/risk/service unavailable);
   `GET /api/dashboard` projection (paper account/positions/activity; bot unavailable).
4. Client: cash fetches + infinite orders/cash in `use-server-paper` (relative
   imports, non-blocking invalidation); dashboard hook + Home wiring with
   in-memory stale snapshot; Status Activity filters/paging/detail/stale;
   paper-preview expiry countdown, outcome-unknown lock + resolution, venue-flip
   clearing; portfolio Activity cash rows.
5. `scripts/serve.ts` static stream error handling; CI runs `test:logic`.
6. Checks: `test:logic`, `tsc`, `lint`, `server:build`. Live smoke if DB available.
7. Docs: scope/spec notes for what actually shipped; this file updated with results.

## Results

Partial-completion pass (2026-12-11, earlier in session): paper cash history
(`GET /api/paper/cash`), Status Activity feed, Dashboard aggregate, paper-preview
review fixes, Portfolio Activity cash rows, serve.ts static-stream hardening,
CI runs `test:logic`. Baseline then: tsc clean, 222/222 logic tests.

Wallet import integration (2026-12-11, later in session):

- Contracts (`src/features/portfolio/contracts.ts`): `LiveWalletSet`,
  `LiveSyncResult`, `LivePosition(s)Page`, `LiveHistoryPage` (unknown basis
  nullable, never zero-filled). Pure base58 32-byte validation +
  `shortAddressLabel` in `wallet.ts` (no bs58 dependency exists).
- Migration `0007_live_wallet.sql` + Drizzle schema: portfolio sync
  state/cursors (`last_head_signature`, `last_resume_cursor`), widened ledger
  checks (`live_chain`; `transfer_in/out`, `network_fee`, `unknown`,
  `correction`), `source_mint`, `portfolio_jobs` (partial-unique active
  dedupe), `portfolio_audit_events` (event names only, no addresses).
- Server `src/server/live/`: pure decoder (buy/sell vs transfers, wSOL folded
  into SOL consideration, fee entry only for the fee payer, failed txs keep
  fee only), FIFO derive (known/partial/unknown basis, deficit for
  incomplete history), service (idempotent set, 409 change-during-sync, 60s
  cooldown 429, audit), durable worker (SKIP LOCKED claim, 60s lease,
  5/10/20/40s backoff, max 5 attempts, finalized-only, idempotent commits
  with fingerprint conflict detection, incomplete on cap/unfetchable/no
  blockTime). Wired into `scripts/serve.ts` alongside the market worker;
  dev CORS now allows Authorization + PUT/POST/DELETE.
- Routes: `PUT /api/portfolios/live/wallet`, `POST /api/portfolios/live/sync`,
  `GET|DELETE /api/portfolios/live`, `GET /api/portfolios/live/history`
  (auth + rate limiter; valuation on-demand spot price, unpriced when
  unsupported — deviation from spec price-mark jobs, recorded in scope #15).
- Client: `fetchLivePositions/History`, `setLiveWallet`, `requestLiveSync`,
  `deleteLivePortfolio`, flatten helpers, `liveApiErrorMessage` in
  `server-client.ts`; `useLivePortfolio` hook (paged positions/history,
  polls while queued/running); Portfolio Live tab replaces the locked card
  (address form with client validation, sync state, positions/history
  load-more, stale/error states). `data-api.ts` gained PUT support.
- Tests: `tests/live/` decoder (10), derive (8), public-key + client (6).
  Suite: 246/246 logic tests pass; `tsc --noEmit` clean; lint clean;
  `server:build` exports all 27 routes incl. the 4 new Live routes.
- Second-review fixes during build: head marker not persisted when an
  incomplete run processed zero signatures; changed-address enqueue no
  longer reuses the old wallet's resume cursors.
- Not done: live HTTP smoke (needs migrated DB — run `npm run db:migrate`
  then exercise the routes); native/dev-build UI verification owed.
  Everything remains uncommitted on top of HEAD `dc37a07` (incl. the earlier
  partial-completion pass); migration 0007 must be applied before start.

## Swiper investigation (2026-12-11, requested mid-pass)

Checked `shakeebshams/swiper` (Python, 6 source files, no tests/CI/LICENSE file;
README claims MIT but GitHub reports no license). Findings:

- It is a standalone Python memecoin bot (GMGN trending scrape via `curl` with
  hardcoded browser/session cookies → Supabase `positions` table → Jupiter v6
  swap in `buy/buy.py`; sell watcher in `sell/main.py`).
- The wired buy path is a placeholder: `buy_token_placeholder` never calls the
  real Jupiter buy, inserts a hardcoded 1 SOL / fake token amount, and the sell
  path is a dummy that marks positions closed without swapping. Exit thresholds
  in code (1.5% / 2% / 300s) disagree with their log messages (2.5% / 50%).
- Money math uses floats; env holds a raw base58 private key; GMGN access
  depends on copied `curl` browser headers/cookies (fragile, likely ToS-unsafe).
- Verdict: do NOT integrate the code. Reimplement the *concepts* (new-token
  age gate, TP/SL/timeout exits, position ledger) in TypeScript on PumpPilot's
  existing seams — market worker (`market_tokens`), risk capture, and the
  transactional idempotent paper service — behind the still-undecided specs
  #12 strategy config, #13 state machine, #16 risk engine, #17 emergency stop.
  GMGN metrics (liquidity/volume/holders) would need a legitimate data source
  (indexer decision, cf. #9/#10); Jupiter stays routing support only (#20),
  with live signing isolated per #21. No code was changed for this item.

## Wallet import integration (2026-12-11, user decision)

User chose: **read-only public address import, full spec 0006 live slice**
(rejected: external-wallet connect, seed/private-key import — the latter needs
the undecided signer spec #21). Scope: set one public Solana address on the
Live portfolio, durable sync job backfilling finalized activity into the
ledger (unknown basis where unknown), positions/history APIs, Live tab wired.
No keys, no signing, no signature verification (spec 0006 AC-4).

## Takeover addendum (2026-12-11, main session)

Two sessions were editing this tree concurrently. Per user direction
the main session took over and finished the combined tree:

- Applied migration 0007 to the dev database (the "not done" item
  above): it had never been applied, so `source_mint` was missing and
  every `portfolio_ledger_entries` select failed.
- Fixed a live bug found by HTTP smoke: cash activity events carried
  the ledger's `SOL` sentinel as `mint`, failing the activity
  contract's 32-char minimum (now `null`).
- Completed the Portfolio merged Activity list (`PaperActivityList`
  was referenced but not yet written when the takeover started) and
  fixed its disabled-style reference; fixed the dashboard hook lint
  error with the render-time reset pattern; moved the page-flatten
  helpers into the pure server client for unit testing.
- Scoped the combined progress: dashboard aggregate, Status activity
  surface, quote-path review majors, cash Activity, and the
  read-only live slice built. Overall estimate about 43% (was about
  41%), same equal-weight scoring as the GA verify record. No Verify
  boxes ticked on API-smoke evidence alone.
- Gates at takeover: `npx tsc --noEmit` clean, `npx expo lint` clean,
  `npm run test:logic` 246/246, `npm run server:build` clean, live
  HTTP smoke passed (auth flow, dashboard, activity sources, deposit
  with idempotent retry, cash list, cash-filtered activity, account).
  Live-wallet HTTP routes still want an authenticated smoke with a
  real tracked address; throwaway users deleted, server stopped.
