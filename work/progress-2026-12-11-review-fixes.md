# Review-major fixes (follow-up to 2026-12-11 check sequence)

Date: 2026-12-11. Base: `8c96ba3` (check sequence commit). Source findings:
`docs/reviews/2026-12-11-main-partial-completion.md` (verdict Blocked on
`dc37a07..924d1b4`; blocker already fixed in `8c96ba3`).

## Scope (user-approved order)

1. Fix remaining review majors, with regression tests.
2. Rerun the live wallet HTTP happy path after the debug fix.
3. Start #10 Wallet tracking (`/architect wallet tracking`).

## Fixes applied

- Major — dashboard realized P&L: `sumRealizedPnlLamports` in
  `src/server/dashboard/derive.ts` sums every ledger position including
  closed zero-quantity ones; `src/server/dashboard/service.ts` uses it
  for the account total. Test in `tests/home/dashboard.test.ts`.
- Major — live query invalidation: `invalidateLiveQueries` +
  `LIVE_POSITIONS_QUERY_KEY`/`LIVE_HISTORY_QUERY_KEY` moved to the pure
  `src/features/portfolio/server-client.ts` (Vitest cannot load the hook
  module due to the `@/` alias in auth-provider), re-exported from
  `use-live-portfolio.ts`; `setWallet`/`requestSync`/`removeLivePortfolio`
  all invalidate both keys. Test in `tests/live/public-key.test.ts`.
- Major — live/dashboard valuation: new `src/server/concurrency.ts`
  (`mapWithConcurrency`, order-preserving, capped at 4) used by both
  dashboard position valuation and live page valuation. Live ledger read
  now projects only derivation fields and orders by occurredAt/entryIndex
  (full history is still required for FIFO derivation; valuation is
  bounded to the returned page). Test in `tests/server/concurrency.test.ts`.
- Major — live infra error masking: `src/server/live/http.ts` logs
  `safeErrorMessage(error)` alongside event/errorName/code, and the
  catch-all now returns spec 0006 code `PORTFOLIO_UNAVAILABLE` instead of
  `LIVE_UNAVAILABLE` (client already maps both).
- Minor — status activity tie paging: per-source order/cursor now match
  the merge order (`occurredAt DESC, id ASC`, resume `id > mark`).
- Minor — dashboard positions `asOf`: newest of ledger time and valuation
  times.
- Minor — zero-quantity live positions: `deriveLivePositions` omits fully
  closed positions from the holdings list. Test in `tests/live/derive.test.ts`.
- Minor — cash key store eviction: `PaperCashKeyStore` no longer evicts;
  unresolved intent keys stay pinned for the session. Test in
  `tests/paper/server-client.test.ts`.
- Minor — `getWalletSignatures`: dropped the unsupported `commitment`
  option; entries explicitly reported non-finalized are filtered
  client-side so an unfinalized head cannot wedge a sync. Test in
  `tests/market/solana-rpc.test.ts`.

Still open from the review: stateful DB-backed service/worker tests
(live enqueue/cooldown/worker, dashboard and activity services) — the
pure-helper tests above cover the logic changed here, but a migrated-DB
integration exercise of the wallet routes is still owed beyond the HTTP
smoke in step 2. Paper-preview slippage bound (spec 0012 AC-6 wording)
remains stale-spec debt for `/architect`.

## Gates

- Targeted suites (dashboard, live derive/public-key/job-conflict,
  concurrency, activity-feed): 6 files, 32 tests passed.
- `npm run test:logic`: 34 files passed, 254 tests passed.
- `npx tsc --noEmit`: clean, exit 0.
- `npx expo lint`: clean, exit 0.
- `npm run server:build`: clean, exit 0. No generated-file drift.

## HTTP happy path rerun (step 2, done)

On the rebuilt server (`npm run server:start`, port 3000, health live
200), a throwaway user was registered and verified through the real
dev-outbox flow, then:

- `PUT /api/portfolios/live/wallet` with
  `11111111111111111111111111111112` returned queued with a job id
  (previously 503 for every valid address).
- `GET /api/portfolios/live?limit=5` returned the tracked wallet in
  queued state with an empty positions page.
- `POST /api/portfolios/live/sync` joined the same job (dedupe intact).

The sync worker attempted the job and hit free-RPC HTTP 429s
(`RPC_UNAVAILABLE`, retryable) — expected on the free tier, not a code
failure. Cleanup: deleted the 5 throwaway `takeover-smoke-livefix-*`
users created during attempts, stopped the server, removed the temp
smoke/cleanup scripts. Port 3000 free.

## Next

- Then #10 Wallet tracking via `/architect`.

## #10 Wallet tracking architect (done)

`/architect wallet tracking` completed 2026-12-11:

- New decision chosen over updating spec 0006 (own wallet) — spec 0020
  covers selected wallets watched per user.
- Staged conversation settled: paste address entry, read metrics plus
  trade drill down in version one, private list capped at 25, dedicated
  trades table plus metrics snapshot, durable jobs, eligibility gate of
  20 closed trades over 30 days.
- Cross check on another model (read only subagent) found 19 gaps,
  notably snapshot timing (rebuild at job completion, not per
  transaction), portion event counting, eligibility deadlock, poison
  transaction handling, job subject dispatch, and delete and audit
  rules. User approved the recommended fixes, including two reversals
  (completion snapshot, known basis only gate). All applied and the
  spec re-read end to end.
- Spec accepted by the user: `docs/specs/0020-wallet-tracking.md`,
  status Proposed (feature linked, /develop advances it).
- Scope linked: #10 heading in-progress, design box ticked, spec link
  added, build milestones and GA closing boxes added in
  `docs/scope/market.md`, At a glance updated in `docs/scope/index.md`,
  two non-blocking follow-ups recorded under Deferred there.

Next step: `/clear`, then `/develop wallet tracking` on spec 0020.
