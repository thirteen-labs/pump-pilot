# Review, main, 2026-12-11

**Reviewed by**: fresh subagent session on the session router (summary pipeline); independence is limited — the author was sonnet, an opus attempt failed for lack of credits, so this is not a fully independent fresh-model review
**Scope**: 55 files, main vs base `dc37a07` (head `924d1b4`)
**Verdict**: Blocked

## Summary
The range ships the dashboard aggregate, the Status activity feed, paper cash history, and the read-only Live wallet slice on solid foundations: exact BigInt/decimal handling, honest unknown-basis derivation, idempotent ledger commits, and a well-tested pure-helper layer. It is blocked by one deterministic server bug that makes `PUT /api/portfolios/live/wallet` fail with 503 for every valid address, plus several majors: dashboard realized P&L silently drops closed positions, Live mutations never refresh the UI queries, the Live positions read is unbounded with sequential RPC valuation, infra errors are masked as `LIVE_UNAVAILABLE`, and the new branching server logic (live service/worker, dashboard and activity services) has no tests.

## Blockers

### 🔴 Live wallet job insert uses an ON CONFLICT predicate that does not match the partial unique index, `src/server/live/service.ts:240`
**Problem**: `enqueueSync` inserts into `portfolio_jobs` with `.onConflictDoNothing({ target: [dedupeKey], where: status IN ('queued','running','retry_wait') })`, generating `ON CONFLICT (dedupe_key) WHERE status IN (...) DO NOTHING`. The partial unique index created in `drizzle/0007_live_wallet.sql:51-53` is `WHERE dedupe_key IS NOT NULL AND status IN ('queued','running','retry_wait')`. PostgreSQL partial-index inference requires the query predicate to imply the index predicate; `status IN (...)` does not imply `dedupe_key IS NOT NULL`, so the insert fails with error 42P10 ("no unique or exclusion constraint matching the ON CONFLICT specification") on every first wallet set / sync request, before any job is queued. This exactly matches the `/check verify` runtime fact: a syntactically valid address got `503 LIVE_UNAVAILABLE` (the catch-all in `src/server/live/http.ts:59-64` converts the raw Postgres error to that code), while the setWallet logic itself has no deterministic rejection of valid input — `parseSolanaPublicKey` (service.ts:291), the portfolio row lock, cooldown, and sync-state handling are all sound, and the contract/schema shapes line up. (If migration 0007 was additionally not applied to the verify database, the same symptom occurs earlier in the path; the log line at http.ts:59-63 records only `errorName`, so the server log from the verify run will discriminate immediately — but the predicate mismatch is wrong in code regardless and fails on a correctly migrated database.)
**Why it matters**: The headline Live feature is dead on arrival — no user can set a wallet or queue a sync — and the generic 503 hides the real error from both users and operators.
**Suggested fix**: Make the ON CONFLICT predicate match the partial index predicate verbatim (include `dedupe_key IS NOT NULL AND ...`), or drop the partial-index `where` and redesign the dedupe (e.g. a plain unique constraint on a generated active-key column). Add a migrated-database integration smoke/test that exercises `setWallet`/`requestSync` end to end so this class cannot regress silently.

## Major

### 🟠 Dashboard realized P&L excludes fully closed positions, `src/server/dashboard/service.ts:142`
**Problem**: `held` filters out zero-quantity positions (service.ts:56), and `realizedTotal` sums realized P&L over `held` only (service.ts:142-145). The paper ledger deliberately retains closed positions with `quantityAtomic = '0'` and non-zero realized P&L (`src/server/paper/ledger.ts:183-184`), so a user who sells everything sees dashboard realized P&L drop to `0` — a fabricated zero for a missing value, against spec 0008 AC-2 ("never rendered as zero") and the section's own contract.
**Why it matters**: The Home account snapshot misreports trading results precisely for users who closed their positions; balance/exposure stay right, realized P&L quietly resets.
**Suggested fix**: Sum realized P&L over all account positions (including zero-quantity ones) while keeping the open-positions preview and exposure/unrealized totals based on held positions only.

### 🟠 Live wallet/sync mutations never invalidate the Live queries, `src/features/portfolio/use-live-portfolio.ts:93`
**Problem**: `setWallet` and `requestSync` (use-live-portfolio.ts:93-103) return the server result without invalidating `live-positions`/`live-history`, despite the hook's own comment claiming mutations invalidate the queries (lines 28-29) and `removeLivePortfolio` doing so. The screen derives everything from the cached first positions page (`walletAddress`, `syncState` at lines 117-118), and the 3s poll only runs when that cached page already says queued/running — so after a successful Track/Sync the UI keeps showing "no wallet tracked" with the input cleared and no confirmation, until an unrelated focus/manual refresh.
**Why it matters**: The primary Live flow appears to do nothing when it succeeds; users re-submit and hit the one-minute cooldown (429) with no explanation of the first success.
**Suggested fix**: Invalidate both Live query keys in `setWallet`/`requestSync` (mirroring `removeLivePortfolio`), and ideally surface the returned sync state in the screen.

### 🟠 Live positions read loads the entire ledger and values sequentially over RPC, `src/server/live/service.ts:310`
**Problem**: `getLivePositions` selects every `live_chain` entry for the portfolio (lines 310-318), derives all positions in memory, then pages — on every poll (the client refetches every 3s while syncing, use-live-portfolio.ts:68-71). Valuation is a sequential `await readSpotPrice` per position in the page (line 371), each costing RPC calls; the dashboard service has the same sequential pattern over all held positions (`src/server/dashboard/service.ts:103-119`). Under the shared per-caller limiter (burst 10, refill 30/min) and with no per-request timeout budget, large wallets/slow RPC will time out or 429-storm.
**Why it matters**: The endpoint degrades linearly with wallet history size and position count; the 3s polling cadence amplifies it exactly while a sync is running.
**Suggested fix**: Bound the derivation (aggregate in SQL or cap/index by mint with a documented limit), parallelize valuation reads with a small concurrency cap, and consider aligning the poll interval with the rate-limiter refill.

### 🟠 Live routes mask all infra failures as `LIVE_UNAVAILABLE` with name-only logging, `src/server/live/http.ts:59`
**Problem**: Any non-`LiveServiceError`/non-RPC failure — Postgres errors, Zod parse failures on responses, config errors from `createRequestLiveService` — collapses to `503 LIVE_UNAVAILABLE` (http.ts:64) and logs only `errorName` (line 62), unlike the worker which logs `safeErrorMessage`. This is what turned the blocker above into an undiagnosable verify failure, and spec 0006's expected code for an unavailable portfolio is `PORTFOLIO_UNAVAILABLE`, not a bespoke catch-all code (the client maps both, but operators lose the distinction).
**Why it matters**: Every future schema/config bug on these routes will present identically and require code-reading to localize; on-call gets no message, code, or SQLSTATE.
**Suggested fix**: Log `safeErrorMessage(error)` (as worker.ts does) alongside event/errorName; map unexpected infra failures to `PORTFOLIO_UNAVAILABLE` per spec 0006, keeping `LIVE_UNAVAILABLE` only if it is adopted deliberately in the contract.

### 🟠 New branching server logic has no test coverage, `src/server/live/service.ts:122`
**Problem**: The added tests cover pure helpers well (decoder, derive, public-key parsing, dashboard merge/derive, activity merge/cursor, cash key store, page flattening), but nothing exercises the stateful/branching code: live service enqueue/cooldown/conflict/delete (`src/server/live/service.ts:122`, `:290`, `:504`), the sync worker claim/lease/resume/backoff/superseded paths (`src/server/live/worker.ts:111`, `:156`), dashboard valuation/totals/asOf (`src/server/dashboard/service.ts:47`), or status activity paging/source states (`src/server/status/activity.ts:129`). A grep of `tests/` confirms no references to these entry points. The partial-index blocker above is precisely the class of bug an integration test of `setWallet` would have caught.
**Why it matters**: The riskiest logic in the range — concurrency, retries, money totals, cursor paging — has no regression net despite the repo running a configured Vitest suite (246 tests passing at review time).
**Suggested fix**: Add DB-backed (or fake-db) service tests for enqueue/cooldown/conflict and worker resume/backoff, plus dashboard-service tests for realized/exposure totals and activity-service paging; keep the pure tests as they are.

## Minor

### 🟡 Status activity tie-order paging can duplicate/skip rows, `src/server/status/activity.ts:69`
**Problem**: Per-source fetches order by `occurredAt DESC, id DESC` (activity.ts:69, :99), but the merge sorts ties by id ascending (`src/server/status/activity-feed.ts:19`) and the cursor resumes with `id < mark.id` (activity.ts:60, :90). For events sharing the same millisecond timestamp in one category, the next page can re-return already-shown rows and miss others.
**Why it matters**: Spec 0011 AC-6 requires deterministic, duplicate-free paging; same-ms ties are rare for sequential paper orders but possible for rapid cash moves and will corrupt page boundaries silently.
**Suggested fix**: Make the per-source fetch order and cursor comparison match the merge order exactly (id ascending within a timestamp), or order fetches by the same key the cursor uses.

### 🟡 Dashboard positions `asOf` ignores valuation times, `src/server/dashboard/service.ts:152`
**Problem**: `positionsAsOf` is the newest ledger entry time per held mint (lines 148-155), while each preview carries a fresher `valuationAsOf` from the live spot read. Spec 0008 defines section `asOf` as the newest source update *or valuation* time represented; labelling a just-valued section with the last trade time understates freshness and can make healthy data look stale in the UI.
**Why it matters**: Freshness labelling is a spec-level trust signal (AC-8); mixed-up timestamps erode it.
**Suggested fix**: Use the newest of ledger time and valuation times (or document valuation time as the positions source time).

### 🟡 Cash key store eviction silently breaks its own pinned-key guarantee, `src/features/portfolio/server-client.ts:284`
**Problem**: `PaperCashKeyStore` caps at 50 fingerprints and evicts the oldest (lines 294-298). The class contract says revisiting an intent reuses its key so an ambiguous failure cannot double-move cash; after eviction, `keyFor` mints a fresh key for that exact intent, reopening the double-move the store exists to prevent — with no signal to the caller.
**Why it matters**: The guarantee holds only within a 50-intent window; a long session that revisits an old ambiguous deposit/withdrawal can move cash twice.
**Suggested fix**: Raise/remove the cap with a deliberate bound (keys are tiny), or refuse/evict explicitly only for intents confirmed successful.

### 🟡 Zero-quantity closed positions appear in the Live positions list, `src/server/live/derive.ts:187`
**Problem**: `deriveLivePositions` keeps positions with `quantityAtomic === 0n` whenever realized P&L is non-zero (line 187), and `getLivePositions` returns them; the Portfolio UI then renders zero-quantity rows with realized P&L (portfolio.tsx:591-630). Spec 0006 positions are holdings; closed lots belong in history/realized totals, not the open-positions list.
**Why it matters**: Users see phantom zero-balance positions cluttering the holdings view.
**Suggested fix**: Filter zero-quantity positions at the service/UI boundary (keep realized known/unknown visible in history), or split realized-only entries out of the positions page.

### 🟡 `getWalletSignatures` claims finalized-only but does not enforce it, `src/server/market/solana-rpc.ts:377`
**Problem**: The client passes `commitment: 'finalized'` to `getSignaturesForAddress` (line 377) — not a documented option for that method — and maps results without checking `confirmationStatus` or `err` (schema captures them at lines 31-37, mapping at ~386-390 drops both). Enforcement currently rests entirely on `getTransaction` with finalized commitment; a confirmed-not-finalized head signature returns null there and the worker marks the whole run incomplete and stalls at that signature instead of skipping to finalized history.
**Why it matters**: The "finalized only" claim (spec 0006 AC-4, worker comments) is accidental; an unfinalized head tx can wedge syncs into incomplete until it finalizes or ages out.
**Suggested fix**: Filter signature infos to `confirmationStatus === 'finalized'` client-side and drop the invalid option, so the worker's incomplete path means genuinely missing history.

### 🟡 Paper-preview server confirm re-prices without a slippage bound against the reviewed quote, `src/app/paper-preview.tsx:344`
**Problem**: The reviewed quote is a client-side spot estimate; on confirm the server re-reads reserves and fills at the new price (lines 336-356, disclosed at line 550). Spec 0012 AC-6/AC-7 expects the review to carry a server-defined slippage bound and confirmation of the quote shown; on a volatile bonding curve the fill can differ materially from the estimate with no bound check or re-review. (Paper-only and disclosed, hence minor; spec 0018's server-prices-at-order decision governs execution.)
**Why it matters**: The two-step review promises "confirm submits only the quote being shown" (AC-8); today the output side of that quote is advisory only.
**Suggested fix**: Either surface a bound (e.g. reject/re-review if the server fill deviates beyond a stated tolerance) or record the deviation explicitly in spec/scope so the review step's promise matches the model.

## Nits
- ⚪ `src/features/portfolio/use-live-portfolio.ts:105`, `removeLivePortfolio` (and the DELETE route) have no caller in `src/app/(tabs)/portfolio.tsx` — dead client code until a delete affordance ships (spec 0006 AC-9).

## Strengths
- Exact-money discipline throughout: BigInt lamports, decimal strings, null-over-zero for unavailable exposure/P&L (`sumLamportsOrNull`), and no float math on balances.
- The live decoder/derive pair is conservative in the right places — unknown basis stays unknown, the network fee is stripped from trade consideration and recorded once, token-for-token swaps are shown as unknown transfers rather than invented trades.
- Paper-preview outcome-unknown handling pins the idempotency key, locks editing, and keeps the retry safe (paper-preview.tsx:90-94, 190-212, 326-330) — a genuinely careful ambiguous-failure design.
- Audit events store event names only — never wallet addresses (service.ts:204-208) — and the worker commits entries plus resume cursor atomically with fingerprint conflict detection (worker.ts:320-372).
- Dashboard/status partial-failure semantics match their specs: per-section/per-source unavailable states, held snapshots marked stale with original `asOf`, signed-out reads failing closed.

## Test coverage
A Vitest logic suite is configured and large (246 tests passing at review time, per the verify signal; CI now runs it). Coverage of the new pure logic is good: live decoder/derive/public-key, dashboard merge/derive, status activity merge/cursor, paper cash key store/flattening/ambiguity classification. The gaps are the stateful paths listed in the Major above — live service enqueue/cooldown/conflict/delete, sync worker claim/resume/backoff, dashboard and status-activity services, and the `useLivePortfolio` invalidation behaviour — plus any migrated-database integration exercise of the wallet routes, which is how the blocker reached verify undetected.
