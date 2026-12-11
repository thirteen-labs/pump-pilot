# Review, main, 2026-12-11

**Reviewed by**: Free Models Router (openrouter/free), fresh subagent session (author: session free models router) — independence limited: same model/router as the author, fresh context only, not a different-model review
**Scope**: 27 files, uncommitted (vs main@8bd155b)
**Verdict**: Changes requested

## Summary
Wallet tracking (spec 0020, scope feature 10) is a faithful, well-structured build: dedicated tables, durable job subject reusing the Live machinery, pure FIFO portion derivation with honest unknown-basis handling, owner-scoped service, and thin rate-limited routes. The headline issues are in the sync worker and polling client: a capped incremental sync loses its stop boundary and can re-read the entire prior history on the free RPC tier, sells are provisionally stored as known-basis before lot matching, detail-screen polling mathematically exceeds its own shared rate limiter, and the critical stateful paths (cap, cooldown, poison skip, cap chaining, fingerprint conflict) have no coverage in the configured test suite. I verified `npx tsc --noEmit` (exit 0) and the tracked Vitest subset (33 tests pass); untracked files outside the supplied scope list (`.easignore`, `work/verify-ui-user.ts`, `work/progress-2026-12-11-apk-ignore.md`) were observed but not reviewed.

## Major
### 🟠 Capped continuation discards the incremental stop boundary and re-reads all prior history, `src/server/live/worker.ts:349`
**Problem**: A continuation job is chained with `payload: { cursor, stopAt, ... }` (worker.ts:485), but the next run computes `const stopAt = payload.cursor === null ? payload.stopAt : null` (worker.ts:349), discarding the carried boundary. When an incremental sync (cursor null, stopAt = last head) processes more than `MAX_SIGNATURES_PER_RUN` (2,000) new signatures — plausible for the busy bot wallets this feature exists to study — the continuation ignores the old head and pages through the entire already-saved history, re-fetching every transaction, in 2,000-signature legs. The same conflation affects manual resume after a poisoned incremental run (`src/server/tracked/service.ts:428-439` resumes from `lastResumeCursor` with `stopAt: null` even when the gap was only in the new segment), re-paging pre-boundary history.
**Why it matters**: Results stay correct (inserts are idempotent), but the cost is the exact resource spec 0020 says is scarce: free-tier RPC reads and transaction fetches multiply on every capped incremental sync, inviting the HTTP 429 failures the feature already documents, and delaying `ready` by whole-history re-reads.
**Suggested fix**: Carry the boundary explicitly in continuation payloads so a resumed/chained run honors `stopAt` even with a non-null cursor (distinguish "continue backfill older than cursor" from "stop at previous head"), and apply the same distinction to the manual-resume payload in `requestSync`.

### 🟠 Sells are stored as known-basis before lot matching, contrary to the completion-derivation rule, `src/server/live/worker.ts:560`
**Problem**: `commitTrackedTransaction` inserts every buy/sell with a SOL value as `basisStatus: 'known'` (worker.ts:560-566). Spec 0020's data model says per-entry basis is the "outcome written by derivation at job completion", and derivation is what decides known/partial/unknown per sell (a sell consuming transfer-in lots is unknown; mixed lots are partial). The provisional value is corrected only when a run completes and rebuilds the snapshot (worker.ts:461-474); during any running sync, and indefinitely after a run exhausts retries (AC-8 correctly keeps the old snapshot, but the newly committed trade rows keep provisional basis), the trades endpoint serves these rows as known.
**Why it matters**: The trade list is the evidence behind the metrics; a sell whose lots have unknown basis reads as known-cost-basis in exactly the failure window where the UI says "last completed metrics are kept". Unknown basis being shown as known undermines the feature's core honesty promise, even though headline snapshot metrics remain correct.
**Suggested fix**: Insert non-SOL trades as `unknown` (SOL/fee legs `not_applicable`) and let the completion derivation write known/partial, matching the data-model rule; no provisional guessing needed since the column is only authoritative after completion.

### 🟠 Detail-screen polling exceeds the shared tracked-wallet rate limiter, `src/features/tracked-wallet/use-tracked-wallets.ts:136`
**Problem**: While syncing, the detail hook polls the entry query every 3s (line 136) and the trades infinite query every 3s (line 153) — and a TanStack infinite-query refetch re-requests every loaded page. Both hit the single per-caller limiter in `src/server/tracked/http.ts:13` (burst 10, refill 30/minute, rate-limit.ts:13-14). Two requests per 3s is 40/minute sustained, above the 30/minute refill, so after the burst drains (~30s into a long sync — precisely when polling matters) roughly every fourth poll returns 429 and the screen flaps stale-refresh error banners.
**Why it matters**: Long first syncs of busy wallets are the normal case, so users will routinely see spurious "latest refresh failed" states and wasted requests against a limiter meant to protect RPC-adjacent endpoints.
**Suggested fix**: Poll only the entry query while syncing and invalidate/refetch trades when the entry transitions to `ready`/`incomplete`/`failed` (or lengthen the combined interval to at least ~6s); keep the list query's single-query 3s polling, which fits the limiter.

### 🟠 Critical stateful paths have no coverage in the configured suite, `tests/tracked/service.test.ts:8`
**Problem**: The real test signal is configured (Vitest, `npm run test:logic`), but `service.test.ts` covers only `normalizeAssetMint` (lines 8-20). The 25-wallet cap under the owner lock (service.ts:253), cooldown precedence active-join → 429 → enqueue (service.ts:402-426), owner scoping, delete-204 leak-safety, poison-signature skip (worker.ts:379-388), cap chaining (worker.ts:476-491), fingerprint conflict (worker.ts:604), and RPC-failure snapshot retention are exercised only by scratch scripts under `work/` that run outside the gate, need a live server/DB/RPC/dev outbox, and still miss several spec critical scenarios (no cap-26th, poison, conflict, or 429-retry case; the smoke sync check at work/smoke-tracked.ts:195 accepts 200, 202 or 429 interchangeably).
**Why it matters**: These are the security- and correctness-bearing branches spec 0020 itself lists as critical test scenarios; a regression (e.g. in dedupe predicates, cooldown, or the completion transaction) would pass `test:logic`, typecheck, and lint undetected.
**Suggested fix**: Add fake-DB/fake-RPC tests for enqueue/cooldown/cap/owner-scope and worker poison/cap/resume paths (the spec follow-up already queues stateful service tests), or promote the scratch smoke/verify scripts into the gated suite with the missing scenarios and stricter status assertions.

## Minor
### 🟡 Win rate denominator includes break-even closed portions, `src/app/tracked-wallet.tsx:178`
**Problem**: The screen computes win rate as `winCount / closedTradeCount` (lines 178-181), but derivation counts a zero-realised known portion as closed while counting it as neither win nor loss (derive.ts:240-241), and spec 0020's value-sourcing table derives win rate from `win_count` and `loss_count`. With any break-even closed portion the displayed percentage is understated.
**Why it matters**: Win rate is a headline behaviour metric for copy-trading candidates; silently diluting it on break-even trades misstates the record the eligible badge rests on.
**Suggested fix**: Denominator `winCount + lossCount`, showing "Unknown" when that is zero.

### 🟡 Completion rebuild derives over the full trade history on every capped leg, with quadratic lot consumption, `src/server/live/worker.ts:409`
**Problem**: Each job completion selects all saved trades for the wallet inside the transaction (worker.ts:409-413), runs derivation whose FIFO uses `lots.shift()` per exhausted lot (derive.ts:174, quadratic for a single-mint-heavy history), then updates changed basis rows one by one (worker.ts:461-474). A capped backfill repeats this per 2,000-signature leg, so total work grows quadratically with history size and the sequential worker loop is blocked for the duration.
**Why it matters**: Busy wallets — the feature's target population — can carry tens of thousands of movements; completion time and lock holding will grow superlinearly and starve own-wallet Live syncs sharing the one claim loop.
**Suggested fix**: Replace queue `shift()` with an index pointer, batch the basis updates, and consider deriving from a pre-transaction read with only a short write transaction (or persisting derivation inputs so rebuilds stay incremental).

### 🟡 List cursor accepts empty/whitespace BigInt fields, `src/server/tracked/service.ts:168`
**Problem**: `decodeListCursor` passes the `pc` numerator/denominator through `BigInt(...)` without a digit check (lines 168-172); `BigInt('')` is `0n` and `BigInt` trims whitespace, so malformed curses such as `" /5"` decode instead of returning the spec's 400 `INVALID_CURSOR`.
**Why it matters**: Impact is confined to the caller's own paging, but invalid cursors should fail closed per the API contract, and lax parsing here invites the same pattern elsewhere.
**Suggested fix**: Validate both parts against `^-?\d+$` / `^\d+$` (and denominator > 0) before converting.

### 🟡 Stale test preferences contradict the real suite, `test-preferences.json:2`
**Problem**: `test-preferences.json` still declares `"tool": null` with gate `typecheck+verify`, while the repo has a configured Vitest suite (`npm run test:logic`; 38 files, 287 tests per the build record — I re-ran the 4 tracked files, 33 tests, all passing).
**Why it matters**: Tooling that reads these preferences (`/test`, `/check review` routing) will judge coverage against a nonexistent "none-by-design" signal and mis-route effort.
**Suggested fix**: Update the preferences file to name the Vitest runner and its gate.

## Nits
- ⚪ `src/server/tracked/types.ts:1`, duplicates the `BasisStatus` union already exported via contracts (`src/features/tracked-wallet/contracts.ts:20-21`); reuse it to keep one definition.
- ⚪ `src/server/database/schema.ts:431`, audit-event check is named `portfolio_audit_event_type` while migration 0008 creates `portfolio_audit_events_event_type_check` (0008:82); align names to avoid future drizzle-kit drift noise.
- ⚪ `src/server/live/worker.ts:379`, the poison-signature branch `continue`s past the lease-extension update at worker.ts:392 that the normal branch performs; extend the lease there too for symmetry on poison-heavy wallets.

## Strengths
- Owner scoping is uniform (session user only, never client-supplied), delete returns 204 always without leaking existence, and audit rows record event names only — the Live privacy pattern faithfully extended.
- Dedupe reuse is correct: service inserts use the shared `ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE` matching migration 0007's partial index verbatim, and the chained continuation is inserted only after the current job is marked completed in the same transaction.
- Derivation keeps unknown basis null (never zero), gates eligibility on the full 20-trade/30-day/ready/complete/known conjunction, and list ordering cross-multiplies BigInt fractions instead of floats to stay exact.
- Thin routes behind the shared limiter, all client HTTP through `data-api.ts` with single-attempt mutations, and the 25-wallet cap enforced under the owner row lock.

## Test coverage
Configured (`configured`): I ran `npx tsc --noEmit` (exit 0) and `npx vitest run tests/tracked` (4 files, 33 tests pass). Derivation coverage is genuinely good — gate boundaries at 19/20 trades and 29/30 days, partial-basis FIFO portions, swap-fee arithmetic, SOL-leg exclusion, null realised profit — and contracts/client helpers (trim/caps, signed atomics, flatten dedupe, error mapping) are solid. The gap is the stateful layer: service cap/cooldown/duplicate/owner-scope/delete and worker poison-skip, cap continuation, backoff/snapshot retention, and fingerprint conflict have no Vitest coverage (see Major above) and are only exercised, partially, by manual scratch scripts against a live stack; derive edge cases for zero-realised portions and eligibility blocked by partial basis are also untested. Full-suite (287) and lint results are from the build record, not re-run here.
