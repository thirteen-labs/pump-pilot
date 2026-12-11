# Review, main, 2026-12-11

**Reviewed by**: OpenCode free-router subagent session (author on same harness model family — the prompt template calls for a different model than the author's; no different-family reviewer was available on this machine, so independence here is limited to a fresh session/context, not model independence)
**Scope**: 12 files (7 code/test reviewed in depth, 5 docs as context), main vs HEAD~1 (commit dcdb9f7, single-commit review; working tree clean for reviewed paths)
**Verdict**: Changes requested

## Summary

The commit wires signed-in paper trading to the server: a typed client + hook (`server-client.ts`, `use-server-paper.ts`), signed-in branches in portfolio, paper-preview, and status, and static web-asset serving in `scripts/serve.ts`. Layering is mostly exemplary — no direct `fetch` in screens/features, all HTTP via `data-api.ts`, mutations single-attempt, screens never see tokens — but the quote-review path does not enforce expiry visibly, ambiguous mutation outcomes can still lead to a second fill/deposit after editing, and the new hook/static-server logic is untested. No blockers: the direct-retry paths dedupe correctly and server capacity checks bound the damage in the riskier paths.

## Major

### 🟠 Quote expiry is not shown and Confirm stays enabled after the TTL, `src/app/paper-preview.tsx:465`

**Problem**: The Confirm button is disabled only while submitting (`disabled={isSubmitting}`, line 465). The review block (lines 454–460) shows the spot time but no expiry time or countdown, and nothing re-renders when the 60s TTL lapses. Spec 0012 AC-6 requires the review to show quote expiry and AC-7 requires "Confirmation is enabled only for a valid, unexpired quote" — the `/check verify` pass on this commit confirmed the runtime behavior: after 60s Confirm is still enabled and only the press-time guard (lines 253–256) rejects it and discards the quote. Additionally the TTL is anchored to the price fetch time, not preview creation: `observedAt: price.observedAt` (lines 213/243) can be up to the 60s query `staleTime` old when the user taps Preview, so a quote can be born nearly expired.

**Why it matters**: Users get no chance to confirm within the window knowingly; a press after expiry silently loses their reviewed quote (and idempotency key) instead of having the button disable/explain itself. Anchoring to a possibly minute-old price observation makes fresh previews expire instantly for users who took time entering an amount.

**Suggested fix**: Refetch (or require freshness of) the spot price at Preview time, anchor expiry to that fresh observation, display the expiry time/remaining seconds in the review block, and disable Confirm (with refreshed-quote copy) once expired — driven by a ticking re-render so the state changes without a press.

### 🟠 Ambiguous mutation outcomes are not surfaced as outcome-unknown; editing after a lost response can double-fill, `src/app/paper-preview.tsx:285`

**Problem**: On a server order failure the catch (lines 285–287) shows `paperApiErrorMessage`, which for network/timeout errors is the generic "We can't reach the server. Check your connection and try again." (via `NETWORK_COPY`, `server-client.ts:138`) — it never says the order may already have completed, contrary to spec 0012 AC-9 ("A lost response is shown as submission outcome unknown… and cannot unknowingly resubmit"). Worse, any subsequent amount/side edit (`changeAmount`/`selectSide`, lines 152–164) discards the quote and its idempotency key and mints a new one on the next preview, so a user who edits after an ambiguous failure and re-confirms places a second order. The same pattern exists for cash: `PaperCashKeyStore` (`server-client.ts:104–112`) remembers only the single most recent (direction, amount) intent, so deposit 1 → other intent → deposit 1 again mints a fresh key and can double-deposit. This contradicts the overclaim at `server-client.ts:81–83` ("an ambiguous network failure can never double-fill") — that holds only for a direct retry with the same key.

**Why it matters**: Timeout/network loss after the server commits is exactly when idempotency matters. The current UI steers users to edit-and-retry, producing duplicate paper fills/deposits and wrong balances/positions — the failure mode the whole key design exists to prevent.

**Suggested fix**: On timeout/network/ambiguous 5xx errors, set an explicit "outcome unknown — this order may have completed" state, block minting a new key for the same intent until account/orders are refreshed and checked (order results carry `idempotencyKey`, so a refreshed history match can resolve it), and keep the original key pinned to the intent. For cash, key the store by fingerprint (map, not single slot) for the session so revisiting an intent reuses its key. Soften the "never double-fill" comment to match the enforced behavior.

### 🟠 New session/static-server logic has no test coverage, `src/features/portfolio/use-server-paper.ts:36`

**Problem**: The entire hook is untested: token-null soft failure, `expireSession()` on definitive 401/`SESSION_INVALID`, session-scoped query keys, signed-out disabled state, and post-mutation invalidation (lines 36–93) have no tests. Likewise `serveStaticClient` in `scripts/serve.ts:83–132` — path-traversal guard, `/api/` fallthrough, HEAD handling, immutable-cache classification — is security-relevant branching with zero tests, and the file's top-level side effects (starts server/DB on import) make it currently untestable as written. Per the review rubric with `TESTS = configured`, untested branching/security/error logic is at least Major territory; the new suite covers only the pure client transport layer.

**Why it matters**: The hook is the token/seam layer for every signed-in paper screen — a regression (e.g. expiring sessions on transient errors, or leaking one session's cached account into another's key) would ship silently. The static handler sits in front of the API on every request; a future edit to the traversal check has no safety net.

**Suggested fix**: Add hook tests with a fake auth provider (signed-out disabled, null-token error without expiry, 401 → `expireSession`, mutation → invalidation) — note this first requires fixing the `@/` imports flagged below so Vitest can load the module — and extract `serveStaticClient` into a testable pure-ish helper (or test via the running server) covering traversal (`%2e%2e%2f`, backslashes), `/api/` fallthrough, HEAD, and cache headers.

## Minor

### 🟡 Order history is silently truncated with no paging path, `src/app/status.tsx:121`

**Problem**: Status fetches 25 orders (`use-server-paper.ts:67`) and displays `slice(0, 5)`; portfolio displays all 25. The hook discards `nextCursor` (returns only `orders`, line 100), so neither screen can page and neither indicates more history exists. Spec 0018 AC-6 defines paginated history and spec 0011 AC-6 expects cursor pagination for activity.

**Why it matters**: Users with >5/>25 orders silently cannot see their older fills; Status also over-fetches 25 to show 5.

**Suggested fix**: Expose `nextCursor` from the hook and add load-more (or at minimum a "+N more in Portfolio/activity" affordance), and pass the display limit through instead of slicing a larger page.

### 🟡 Positions section shows the empty state when the account failed to load, `src/app/(tabs)/portfolio.tsx:289`

**Problem**: When `account === null && accountError`, the wallet section correctly shows an error + Retry, but the Positions branch order (line 287 check, then `account === null && !accountError` loading, else empty) falls through to the "No paper positions/fills yet" empty card.

**Why it matters**: A load failure is presented as "you have no positions," violating the explicit-states rule (spec 0012 AC-10/0011 AC-8: missing values are never shown as empty/zero) and contradicting the error card directly above it.

**Suggested fix**: Add an explicit `accountError` branch for Positions (error copy or reuse of the wallet error state) before the empty state.

### 🟡 Stale orders are shown with no stale marker or retry on refetch failure, `src/app/status.tsx:118`

**Problem**: If orders are cached and a refetch/invalidation fails, `ordersError` is set but the first branch renders the cached rows silently. The error+Retry branch requires `orders === null`. The portfolio wallet card models this correctly (`readError` "Showing the last loaded balance…", `portfolio.tsx:269–273`); the two order lists do not.

**Why it matters**: After placing an order, a failed refresh can leave Status/Activity showing pre-trade history with no indication it is stale (spec 0011 AC-8 requires stale marking).

**Suggested fix**: When `ordersError && orders?.length`, render a stale notice (and retry affordance) above the cached rows, mirroring the wallet card.

### 🟡 Server Activity omits cash movements entirely, `src/app/(tabs)/portfolio.tsx:314`

**Problem**: The signed-in Activity list renders orders only. Deposits/withdrawals — visible in the signed-out device activity via wallet transactions — never appear, so after a deposit the Activity section is empty while the balance changed.

**Why it matters**: Parity regression for signed-in users and confusing history: balance changes with no corresponding activity entry.

**Suggested fix**: Include cash movements in the signed-in activity feed when a cash-history read exists (or label the section "Orders" until it does) so the history explains the balance.

### 🟡 A reviewed quote survives a sign-in-state flip and silently changes execution venue, `src/app/paper-preview.tsx:76`

**Problem**: `serverMode` is derived per render, but nothing clears `quote` when it changes. If the session expires (or signs in) between Preview and Confirm, the same quote object — created and worded for one venue — is confirmed in the other: e.g. a server-mode quote (server re-reads spot) becomes an on-device fill at the stale estimate, with balance/position sources swapped underneath.

**Why it matters**: The user confirms one set of terms and gets another account/price model; in the device direction the server idempotency key is meaningless.

**Suggested fix**: Clear quote (and error/result) when `serverMode` changes, e.g. an effect keyed on `serverMode` resetting the quote state.

### 🟡 Static file stream has no error handling, `scripts/serve.ts:129`

**Problem**: `createReadStream(filePath).pipe(response)` has no `error` listener. If the file is removed/truncated between `statSync` and stream open (redeploy mid-request), the stream emits `error` with no handler — an unhandled error on a request stream can crash the process / wedge the response. Relatedly, `statSync` blocks the event loop per asset request, in the same process as the API and market worker.

**Why it matters**: A routine redeploy window could take down the server process serving both API and assets.

**Suggested fix**: Attach an error handler to the read stream that destroys/ends the response (and logs via the existing safe logger) if headers are unsent; consider async `stat` if asset volume grows.

### 🟡 Mutation result waits on two sequential refetches, `src/features/portfolio/use-server-paper.ts:71`

**Problem**: `invalidatePaperQueries` awaits account invalidation then orders invalidation sequentially, and `placeOrder`/`moveCash` await both before returning. The preview screen keeps `isSubmitting` ("Confirming…") until refetches finish — up to two 10s timeouts in the worst case — before showing an already-confirmed fill.

**Why it matters**: Post-fill UX latency/freeze unrelated to the mutation itself; the result is known before the refetches complete.

**Suggested fix**: Run the two invalidations concurrently (`Promise.all`) and don't gate the mutation's return value on refetch completion (fire-and-forget invalidation is TanStack's normal pattern).

### 🟡 `@/` alias imports inside `src/features` break Vitest loading and local convention, `src/features/portfolio/use-server-paper.ts:4`

**Problem**: Lines 4–6 import via `@/features/auth/auth-provider`, `@/services/data-api`, etc. AGENTS.md says inside `src/features/` prefer relative imports so pure modules load under Vitest/tsx, and every sibling feature file (including the new `server-client.ts:1–2`) uses relative imports. There is no Vitest alias config in the repo, so a test importing this hook would fail module resolution — directly enabling the untested-hook gap above.

**Why it matters**: Convention drift in the exact seam that needs tests; future tooling (tsx smokes) may break the same way.

**Suggested fix**: Switch to relative imports (`../auth/auth-provider`, `../auth/client`, `../../services/data-api`), matching `server-client.ts`.

## Nits

- ⚪ `src/app/status.tsx:148`, the activity Retry Pressable is only visually disabled while loading (`styles.disabled`) — it lacks the `disabled` prop/`accessibilityState` the file's own `RetryButton` uses, so taps during a refetch fire duplicate invalidations.
- ⚪ `src/features/portfolio/server-client.ts:91`, idempotency entropy is 32 bits of `Math.random` — collision odds are acceptable at paper-trading volume and a collision fails safe (server 409 on fingerprint mismatch), but `crypto.getRandomValues` (available in RN/web) would remove the question.
- ⚪ `src/app/paper-preview.tsx:278`, buy/sell result strings are near-duplicate templates differing only in the verb; one parameterized sentence would be easier to keep consistent.
- ⚪ `src/app/(tabs)/portfolio.tsx:95`, the header copy keys off `signedIn` regardless of the selected mode, so the Live tab also announces server paper funds.

## Strengths

- Layering discipline is excellent: screens never touch tokens or `fetch`; all HTTP goes through `data-api.ts` (`requestJson` for reads with built-in GET retry, `requestJsonCommand` single-attempt for mutations), satisfying the AGENTS.md rules with no exceptions in the new code except the alias nit above.
- Idempotency design for the direct-retry path is right: per-quote order keys retained with the quote, per-intent cash keys, `duplicate` surfaced to the user ("already recorded on the server"), and server re-pricing on confirm with result copy taken from the server fill rather than the estimate.
- Error/loading/empty states are explicit in most branches (wallet-idempotent retry pattern, stale-balance caption, session-expiry handling copied faithfully from the sessions screen, including root cache-clear on `expireSession`).
- Good reuse: `PaperWalletCard`/`PaperPositionsList` are shared between device and server modes via a caption prop and structural typing rather than duplicated components.
- The new test suite asserts meaningful behavior, not mocks: bearer header and URL shapes, single-attempt-on-503 with call-count assertion, cursor params, duplicate cash parsing, and the full error-mapping table. I re-ran it: 10/10 passed.
- The static-asset handler shows real care: decode-then-resolve traversal check, `/api/` fallthrough, HEAD support, and immutable caching only for hashed paths.

## Test coverage

Configured runner (Vitest); 204 logic tests green this session per the `/check verify` pass, and the new `tests/paper/server-client.test.ts` (10 tests) re-passed under my rerun. Covered well: client reads/mutations (wire shape, auth header, schema parsing), single-attempt mutations, duplicate and domain-error propagation, idempotency-key generation/store basics, and `paperApiErrorMessage` mapping. Not covered: `use-server-paper.ts` (all session/token/invalidation branching), the three screens' new signed-in logic (quote creation with key, expiry guard, ambiguous-outcome handling, mode-flip behavior, cash retry key reuse in situ), and `scripts/serve.ts` static serving. Runtime facts from verify are consistent with the code: the quote-expiry behavior maps to the Major above; the intermittent token-price unavailability is an upstream Solana RPC 429 surfacing as a 503 that the client correctly reports rather than masks (later success confirms no client-side wedging), and live signed-in deposit/buy/portfolio/status reads exercising the hook paths end-to-end reduce — but do not eliminate — the hook's missing unit coverage.
