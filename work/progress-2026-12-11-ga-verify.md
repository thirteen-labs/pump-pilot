# GA verify pass — 2026-12-11

Follow-up to `work/progress-2026-12-11-client-wiring.md` (~41%, 1380/3400).
Runs the formal `/check verify` gate for features #6 (mobile shell, spec
0002), #30 (settings appearance and About, spec 0005), #32 (Status center,
spec 0011), and #33 (paper order preview, specs 0012 + 0018) on commit
`dcdb9f7`. Method: production web build served by the Node server on port
3000, driven in a real browser tab signed out first, then signed in through
the real sign-in form with a throwaway verified local user (deleted after,
cascades its portfolio/orders). Supporting checks: HTTP probes and
`npm run test:logic` (27 files, 204/204 green this run).

Headline: every exercised happy path worked, including the full signed-in
loop (deposit 0.25 SOL → spot quote → edit-invalidated quote → re-quote →
server-confirmed buy → server-derived Portfolio and Status activity).
All FAIL verdicts below are conformance gaps (specced items not built or
superseded), not runtime breakage, with one nuance on the expired quote.

## #6 Mobile shell and navigation (spec 0002) — FAIL as written, superseded

- AC-2 tabs: met. Five tabs in order Home, Discover, AI Bot, Portfolio,
  Settings, each 62dp high, selected state correct per screen.
- AC-5 no fabricated values: met. Home shows Unavailable for account,
  automation, positions, activity; Discover rows are real worker records
  (feed grew 9 → 11 tokens during the pass).
- AC-4 detail/preview shells with unavailable states: met in evolved form.
  Invalid mint → "Token details are unavailable / The token address is
  invalid." plus Try again and Back to Discover, and the raw invalid
  address is never shown. Missing mint → "No token selected." state.
- AC-1 (always dark), AC-3 (exact foundation empty-state copy), AC-8 (no
  server requests): superseded by later features (spec 0005 appearance
  modes; real Discover/Portfolio data; tracer-bullet networking). The spec
  text itself is now stale and should be reconciled, not the code.
- AC-7 on web: tab/radio targets measured ≥48dp, aria labels present.
  Text scaling, safe areas, reduced motion, native back: blocked, need a
  native/dev build and device.

## #30 Settings appearance and About (spec 0005) — BLOCKED (exercised parts pass)

- AC-1: met. Four radios Default/Dark/Light/System; Default selected on
  first load with nothing saved.
- AC-2: met on web. Body backgrounds measured: Default rgb(8,11,18),
  Dark rgb(10,10,10), Light rgb(247,248,252). System with the OS in dark
  mode resolved to the Dark palette, which differs from Default, proving
  System never resolves to Default. Palette followed clicks across
  Settings and Home. Native appearance/status bar: blocked (no dev build).
- AC-3: met on web. Each selection saved to localStorage and survived
  full reloads with the same radio checked and palette applied.
- AC-4 read side: met. Storing a bogus value then reloading selected
  Default, applied the Default palette, and showed the exact inline text
  "Could not load your appearance setting. Default is in use."
- AC-4 save side: blocked. Forcing storage writes to throw (prototype and
  instance overrides) did not trigger the failure path because the app
  storage layer captured its writer at load. The message and prior-choice
  retention remain unexercised at runtime; unit coverage stands.
- AC-5: met. Appearance at top, About App at bottom with Tools used link,
  other sections intact, radio semantics exposed, targets 48dp.
- AC-6: met. About lists only `GET /api/tokens`, `GET /api/tokens/:mint`,
  and the generic "Solana RPC provider." label. No health routes, origins,
  or credentials.
- AC-7: met except the open-failure case (blocked). Tool and recognized
  SPDX license links carry Open actions; SPDX expressions render as
  supplied text with no link; the Solana RPC provider entry has no link.
- AC-8/AC-9: partially runtime-proven. The generated catalog feeds the
  screen correctly (below). Generator fixture behavior (transitive
  inclusion, missing-metadata warnings, lockfile failure) is covered by
  the logic suite, not re-proven at runtime here.
- AC-10: met. `/tools-used` shows the curated Built with list (Expo,
  Expo Router, React Native, FlashList, iconoir, Inter, Drizzle ORM,
  Zod, Solana RPC provider), then License types sorted by count:
  "573 production packages across 17 license types", MIT 500 packages
  down to single-package entries. No per-package list, no versions.

## #32 Status center (spec 0011) — FAIL

- AC-1/AC-2: met. One screen with Server, Network, Activity. Server shows
  App API, Database, Market worker, Solana RPC each Operational with its
  own check time; the API body is clean (4 components, no raw errors).
- AC-3: met. Connection type Unknown stays Unknown, Internet reachable
  and App API reachable shown separately, no IP address.
- AC-4: met. All of the above readable signed out; Activity shows
  "Sign in required" signed out and only the signed-in user's own order
  rows when signed in.
- AC-5: missing. Activity has no signal/execution/risk/incident filters
  and rows do not open details. It renders the latest 5 paper orders.
- AC-6: missing. No cursor paging UI (fixed latest 5). The specced
  `GET /api/status/activity` route does not exist (probed: 404); the
  client reads `/api/paper/orders` instead.
- AC-7: partially exercised. Manual Refresh status works and check times
  advance. The 30-second foreground interval, focus refresh, and
  background pause were not observed this pass.
- AC-8/AC-10: partially exercised. Loading, empty, and signed-out states
  are explicit. Stale-after-failure marking not forced this pass.
- AC-9: blocked. Session-expiry clearing of Activity was not forced at
  runtime (hook behavior is unit covered).
- AC-11: met. Rows show only type, short mint, time, and SOL amount.

## #33 Paper order preview (specs 0012 + 0018) — FAIL (two display gaps)

- AC-1: met. Validated token name/symbol shown; invalid context shows the
  unavailable state with no raw mint (see #6).
- AC-2: met. "Paper mode / No real SOL moves" always shown; no live
  switch, signer, or wallet action anywhere on the path. Portfolio Live
  radio is locked.
- AC-3: met. Neither Buy nor Sell preselected; Preview order with no side
  says "Select Buy or Sell first." Buy takes SOL, Sell takes token units,
  and selling 999,999,999 against a 1,788,333.313527 position was rejected
  with "Insufficient paper position. Available 1788333.313527 OUROBOROS."
- AC-4: met. Amounts start empty. SOL shows "Up to 9 decimal places" and
  rejects 0 ("Amount must be greater than 0 SOL.") and 10 decimal places
  ("Use at most 9 decimal places."). Sell shows the token's 6 decimals.
- AC-5: deviates from spec 0012 by approved spec 0018 design. Signed-out
  users quote and confirm on the on-device paper account (the screen says
  so explicitly) instead of being blocked to a sign-in prompt. Signed-out
  validation states were exercised ("Insufficient paper balance.
  Available 0 SOL."); a signed-out happy-path fill was not re-driven this
  pass (funding the device wallet was out of scope here).
- AC-6: partial. Review shows estimated output, spot execution price,
  spot time, and the zero swap fee server model. Missing: a slippage
  bound and any quote expiry time or countdown.
- AC-7: partial. Editing the amount after quoting discarded the review
  immediately (re-quote required). But after the 60s TTL the review stayed
  visible with Confirm enabled for a further 90s wait; clicking Confirm
  then correctly refused with "This quote has expired. Preview the order
  again to get a fresh quote." and no fill. Safe outcome, wrong enabled
  state per the criterion's letter.
- AC-8: mostly met. Confirm submitted exactly the reviewed quote and the
  fill was presented only from the server response. Pending-state disable
  and same-key retry were not re-driven this pass (server idempotency is
  covered by the 14-check HTTP smoke and the client logic tests).
- AC-9: partial. Result copy states the confirmed quantity and zero fee
  and links View Paper Portfolio, but uses plain copy rather than the
  specced order-state values. Lost-response handling not exercised.
- AC-10: met. No-side, zero, decimals, insufficient balance/position,
  expired quote, invalid mint, and transient spot unavailability each
  produced an explicit recoverable message. Nothing missing rendered as
  zero (detail spot temporarily showed "Price is unavailable right now"
  with a 503 from the price route behind it, then recovered).
- AC-11: met. Existing Obsidian components, labelled numeric inputs
  ("Buy amount in SOL", "Sell amount in tokens"), radio semantics.

Spec 0018 surfaces: `GET /api/paper/account` returns 401 unauthenticated
(probed). Deposit via `POST /api/paper/cash` and buy via
`POST /api/paper/orders` were exercised end to end through the UI this
pass (0.25 SOL in, 0.05 SOL buy, 0.2 SOL balance, position and activity
derived from the server ledger). No server sell fill this pass (sell
quote only, then expired by design of the test).

Console: three network errors total, all handled by the UI (one spot
price 503, two invalid-mint price 400s). No script errors.

## Cleanup

Throwaway user deleted (cascade), setup script removed, browser tab
closed, production server stopped. Working tree clean apart from this
record and the review artifacts.

## /check review — Changes requested (0 blockers, 3 majors)

Fresh subagent session over commit dcdb9f7 (12 files). Author model is
this harness session (OpenCode free router, non-Claude; no Claude config
on this machine), so independence is limited to a fresh session, not a
different model family. Full findings:
`docs/reviews/2026-12-11-main-paper-wiring.md`. Scope: ticked Review it
for #33 (trading) and #32 (foundation). #15 has no Review box in scope.
No Verify boxes ticked anywhere this pass (no PASS verdicts).

Majors:
- `src/app/paper-preview.tsx:465` — Confirm stays enabled after the 60s
  TTL with no expiry shown, and the TTL anchors to the price-fetch time
  (up to 60s stale), so a fresh quote can be born nearly expired. Matches
  the runtime observation above; fix by refetching at Preview time,
  showing expiry, and disabling Confirm when it lapses.
- `src/app/paper-preview.tsx:285` — lost-response outcomes never show as
  outcome unknown. Editing amount/side after an ambiguous failure mints
  a new idempotency key and can double-fill; the cash key store has the
  same single-slot flaw. Direct retries with the same key dedupe
  correctly, so no blocker, but the "never double-fill" comment
  overclaims.
- `src/features/portfolio/use-server-paper.ts:36` — the hook (token,
  expiry, invalidation branching) and `serveStaticClient` in
  `scripts/serve.ts` have no tests; the hook also uses `@/` imports
  inside `src/features/`, which breaks Vitest loading there.

8 minors (positions empty-state on load failure, no stale marker on
cached orders, cash movements absent from signed-in Activity, quote
survives a sign-in-state flip, static stream error handling, sequential
refetches gating the fill result, silent order-history truncation,
import alias above) and 4 nits. Strengths: clean data-api layering with
tokens never in screens, correct direct-retry idempotency, meaningful
client tests (reviewer re-ran 10/10 green), shared wallet/positions
components reused across modes.

## Updated progress estimate

Unchanged at ~41% (1380/3400). This pass added proof, not features, and
no Verify box ticks: #30 is blocked on unexercised subpoints, #6/#32/#33
fail conformance on the items above. The value of the pass is a precise,
evidence-backed blocker list (below) replacing assumptions.

## Next recommended steps

1. Fix the quote path majors (#33, `/develop`): refetch spot at Preview
   time, show expiry and disable Confirm when it lapses (or amend spec
   0012 AC-6 to the zero-fee spot model); add an explicit outcome-unknown
   state for lost responses and pin the original idempotency key to its
   intent (cash store keyed by fingerprint) so edit-and-retry cannot
   double-fill; clear the quote on sign-in-state flips. Fold in the two
   explicit-state minors (Positions on account load failure, stale
   marker on cached orders).
2. Add the missing tests (`/test`): hook token/expiry/invalidation
   branching and the static file handler (traversal, fallthrough, HEAD,
   cache headers). Switch the hook to relative imports first so Vitest
   can load it; extract the static handler if import side effects block
   testing.
3. Build the specced Status Activity surface (#32): `GET
   /api/status/activity` with filters, cursor paging (25/50), and detail
   rows, or amend spec 0011 to the orders-only feed. Needs a decision
   first (`/architect`), then `/develop`.
4. Reconcile spec 0002's superseded ACs (always dark, foundation copy,
   no-requests) so #6 can be judged against current specs.
5. Native/dev build verify: SecureStore persistence, appearance native
   application, text scaling, safe areas (#6/#30 remainders), then the
   first EAS preview build and `docker compose up` proof (#1/#26).
6. Slice 3 gate unchanged: `/architect` for strategy configuration
   (#12) and the state machine (#13).
