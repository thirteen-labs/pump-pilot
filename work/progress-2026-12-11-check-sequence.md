# Check sequence record · 2026-12-11

Sequence requested by the user: `/check verify`, then `/check review`,
then `/audit`, then `/debug`, then `/sync`, then commit. Base commit
under review is `924d1b4`. Tracer Bullet build approach applies, so a
real path through the app, the API, the database, and the worker is
the bar. A throwaway web user was created through the real register
flow for the browser pass and will be deleted before the final commit.

## Phase 1: `/check verify` (run on the production web build at `http://127.0.0.1:3000`)

Commands run: `npm run server:build` (exit 0), `npm run server:start`
(health live 200), `npm run test:logic` (246 of 246 pass),
`npx tsc --noEmit` (clean), `npx expo lint` (clean).

Unauthenticated API probes: `/api/health/status` 200,
`/api/dashboard` 401, `/api/status/activity` 401, `/api/paper/cash`
401, `/api/portfolios/live` 401, `/api/portfolios/live/history` 401.
Authenticated HTTP smoke (`smoke-takeover.ps1`): register and verify
issued a session; dashboard account, positions, and activity
available with bot unavailable; deposit of 250000000 lamports
recorded once and its retry returned duplicate true with the same
balance; cash list returned the deposit; cash filtered activity
returned the same event; account showed the balance. Result SMOKE_OK.

Browser pass evidence, in order:

1. Signed out Home (`/`): section order Account snapshot,
   Automation, Open positions, Recent activity, Explore Discover.
   Every account value said Unavailable with honest copy that values
   are never shown as zero when they cannot be loaded. Automation
   said bot and emergency stop data are not connected, with Bot
   state, Emergency stop, and Active strategies Unavailable.
   Positions said unavailable rather than claiming none. Recent
   activity said unavailable rather than inventing events. Covers
   spec 0008 AC-1 to AC-6 for the default shell. Screenshot saved by
   the browser tool under the OpenCode browser exports folder.
2. Signed out Status (Settings link to `/status`): Server showed
   App API, Database, Market worker, and Solana RPC all Operational
   with check times and no raw errors. Network showed connection
   type Unknown, internet reachable Yes, app API reachable.
   Activity showed Sign in required. Covers spec 0011 AC-1 to
   AC-4 and AC-10 and AC-11 for the public part.
3. Real register flow in the browser: create account, six digit
   code from the local dev outbox, verified. Home then showed Mode
   Paper, Balance 0 SOL, Exposure 0 SOL, Realized P&L 0 SOL,
   Unrealized P&L 0 SOL, Daily loss Unavailable, with an `As of`
   time on the account section. Bot stayed Unavailable beside a
   healthy account (independent section states). Positions said
   No open positions and activity said No recent activity, each
   with its own `As of` time. Screenshot saved by the browser tool.
4. Portfolio deposit through the UI: entered 0.25 SOL, confirmed,
   balance showed 0.25 SOL with the confirmation copy, and the
   merged Activity list showed a Paper deposit row worth +0.25 SOL.
5. Live tab: pasted `not-a-wallet`, pressed Track wallet, and the
   screen answered that it is not a valid Solana wallet address.
   Pasted a syntactically valid empty wallet address
   (`11111111111111111111111111111112`) and pressed Track wallet:
   the request `PUT /api/portfolios/live/wallet` returned 503 with
   code `LIVE_UNAVAILABLE` and the screen showed the generic
   temporarily unavailable copy. This is a real failure, recorded
   here for `/debug`. It blocks spec 0006 AC-4 as built.
6. Token detail for FreshPump (FRSH) showed the live spot price
   read from bonding curve reserves. Paper preview opened with
   Paper mode and No real SOL moves labels, the validated token
   name and symbol, server paper capacity of 0.25 SOL, neither Buy
   nor Sell preselected, and an explicit Preview order action.
7. Quote path: chose Buy, entered 0.01 SOL, pressed Preview order.
   Review showed the estimated output, the spot price and its
   time, the server model sentence (server re-reads spot at
   confirm, zero swap fee), and `Quote expires at` the stated time
   with a live seconds countdown. After the 60 second window
   lapsed live in the browser, the review said the quote had
   expired, the button label became Quote expired, and Confirm was
   disabled. Previewing again minted a fresh quote anchored to a
   fresh spot read. Confirming it showed the server fill copy,
   balance 0.24 SOL, and the position on the same screen.
8. Outcome unknown simulation: the page fetch for the order POST
   was made to throw once, as a lost response. The screen locked
   both side radios (disabled), made the amount field read only,
   disabled Preview order, kept the quote review visible, showed
   Outcome unknown copy telling the user not to edit and to retry
   safely, and relabelled the button Retry confirm safely. After
   restoring fetch, one retry tap confirmed the buy exactly once:
   balance 0.23 SOL and position doubled to two buys. This proves
   the pinned key and locked editing behaviour against spec 0012
   AC-8 and AC-9 in the simulated loss case.
9. Signed in Home after the buys: Balance 0.24 SOL at first read,
   Exposure 0.009999999 SOL, Unrealized P&L from the exact SOL
   decimal string, one FRSH position row, one Paper buy activity
   row with filled status and source time, bot still Unavailable,
   each populated section with its own `As of` time. Covers spec
   0008 AC-2, AC-4, AC-5, and AC-8 for populated data.
10. Signed in Portfolio: server paper wallet 0.24 SOL, one FRSH
    position with cost basis 0.01 SOL, merged Activity newest
    first with the Paper buy row above the Paper deposit row.
11. Signed in Status: All, Executions, and Cash filters over the
    merged feed; the Cash filter narrowed to the deposit row;
    expanding that row showed sanitized detail (Direction, Amount,
    Asset); trailing copy states that Signals, Risk events, and
    Service incidents are unavailable rather than empty. Covers
    spec 0011 AC-5 and AC-6 for the connected categories plus
    AC-10 and AC-11.
12. A full URL reload signed the web build out again. That matches
    the recorded web design (session held in memory only) and was
    worked around by signing in again and using in app navigation.

### Verify verdicts

1. Feature 22 Dashboard (spec 0008): BLOCKED, not PASS. Exercised
   and met: AC-1 section order and navigation presence, AC-2
   unavailable and available account values, AC-3 unavailable bot
   values, AC-4 unavailable, empty, and populated positions, AC-5
   unavailable, empty, and populated activity, AC-6 independent
   section states, AC-8 per section source times, AC-9 failing
   closed with 401 probes. Not exercised: AC-7 stale marking after
   a failed refresh in the live screen (unit covered), AC-3 View
   all and emergency confirmation route (no emergency feature yet),
   fixture steps for missing token metadata, and the accessibility
   step with large text and keyboard order. Build it box in scope
   also still has the bot and strategy connection subpoint open.
2. Feature 32 Status center (spec 0011): BLOCKED, not PASS.
   Exercised and met: AC-1 one screen with Server, Network, and
   Activity, AC-2 friendly component states with check times and
   no raw errors, AC-3 unknown connection type kept unknown, AC-4
   public sections signed out with sign in prompt for Activity and
   401 on the API, AC-5 time ordered rows with type, label, status,
   and time plus expandable sanitized detail, AC-6 filters present
   and API cursor behaviour unit and smoke covered, AC-10 partial
   failure states explicit with unavailable sources labelled,
   AC-11 no credentials or raw logs in rows or detail. Not
   exercised live: signal, risk event, and service incident row
   filtering because those producers do not exist yet, cursor
   paging past page one in the screen (only two events existed),
   AC-7 background pause, AC-8 stale retention after a failed
   refresh in the screen, and AC-9 session expiry clearing retained
   Activity through the expiry flow.
3. Feature 33 Paper order preview (spec 0012): FAIL as written.
   Exercised and met: AC-1 validated token context, AC-2 paper
   only labels with no wallet or signing action, AC-3 deliberate
   side selection with nothing preselected, AC-4 empty exact
   decimal entry, AC-6 estimated output, execution spot price,
   zero fee statement, quote time, and quote expiry all shown,
   AC-7 expired quote disables Confirm and editing discards the
   quote, AC-8 one key bound to the shown quote with a simulated
   lost response resolving through a safe retry to exactly one
   fill, AC-9 server fill copy with non fill presentation for the
   lost response, AC-10 expired quote state explicit. Still
   failing as written: AC-6 asks for a server defined slippage
   bound value in the review; the screen shows the server model
   sentence instead, and the accepted zero fee spot deviation is
   recorded in the scope but the spec text is not reconciled.
   Not exercised this run: AC-5 signed out prompt with destination
   restore, AC-11 large text and assistive behaviour, and sell
   side capacity errors.
4. Feature 15 Portfolio and accounting, live slice (spec 0006):
   FAIL. AC-4 fails at the first step: setting a valid public
   wallet address returned 503 `LIVE_UNAVAILABLE` in the browser
   pass above. The invalid address validation path works. Paper
   side behaviours in the same pass (deposit, buy, merged
   activity, dashboard read) all behaved. The live failure is
   handed to `/debug` in this sequence.
5. Cash history (spec 0006 and 0018 surface): met at the API and
   screen level in steps 4, 10, and 11 above, plus idempotent
   retry proof in the HTTP smoke.

Scope updates from this phase: none ticked. No feature earned a
PASS verdict, so no Verify it box changes. Spec 0008 `verify.md`
steps that were actually run and passed will be ticked in the
`/sync` phase so the record matches what ran, after the live
wallet fix attempt settles the final tree state.

## Phase 2: `/check review` (fresh subagent, commit range `dc37a07..924d1b4`, 55 files)

Author model confirmed by the user as sonnet. An opus reviewer
attempt failed because that model needs credits this account does
not have, so the review ran in a fresh subagent session on the
session router with the independence limit stated in the findings.

Verdict: Blocked. Findings in
`docs/reviews/2026-12-11-main-partial-completion.md`.

1. Blocker (1): ON CONFLICT predicate mismatch in
   `src/server/live/service.ts` line 240 against the partial unique
   index in `drizzle/0007_live_wallet.sql`. Every wallet set fails
   with Postgres 42P10 and surfaces as 503 `LIVE_UNAVAILABLE`. This
   matches the verify failure exactly.
2. Majors (5): dashboard realized P&L sums held positions only, so
   fully closed positions drop out and the total fabricates a
   zero (`src/server/dashboard/service.ts` line 142); live wallet
   and sync mutations never invalidate the live queries, so a
   successful Track or Sync shows no change
   (`src/features/portfolio/use-live-portfolio.ts` line 93); live
   positions read loads the whole ledger and values sequentially
   over RPC on every poll (`src/server/live/service.ts` line 310);
   live routes mask all infra failures as `LIVE_UNAVAILABLE` with
   error name only logging (`src/server/live/http.ts` line 59);
   no tests cover the live service and worker, the dashboard
   service, or the activity service branching logic.
3. Minors (6) and nits (1): activity tie order paging can duplicate
   or skip same millisecond rows; dashboard positions `asOf`
   ignores valuation times; the cash key store 50 entry cap can
   silently break its pinned key guarantee; zero quantity closed
   positions appear in the live positions list; `getWalletSignatures`
   claims finalized only without enforcing it; paper preview
   confirm re-prices without a slippage bound against the reviewed
   quote; `removeLivePortfolio` has no caller yet.

Scope updates from this phase: ticked `Review it` for feature 22
Dashboard in `docs/scope/product.md`. Features 32 and 33 already
carried ticked Review boxes from the earlier review round. Feature
15 has no Review box in its scope section, so nothing to tick
there. No code was edited by the review.

## Phase 3: `/audit` (gap fill)

Root `AGENTS.md` and the nested server and auth context files already
exist, so this ran as a conservative gap fill. The user approved
applying the proposed additions before any context edit was made.

Applied additions:

1. Root `AGENTS.md`: corrected the `db:migrate` comment to list
   migrations 0001 through 0007, matching `scripts/migrate.ts`, and
   added the existing `npm run db:backfill-token-risk` command.
2. `src/server/AGENTS.md`: added key file rows for spot price, risk
   capture, pump program constants, paper trading, dashboard,
   status activity, and live wallet tracking modules.
3. `src/server/AGENTS.md`: added conventions for transactional paper
   fills with duplicate key handling, independent dashboard section
   failure, sanitized status activity details, read only live wallet
   tracking with no stored keys, and shared spot reads between the
   price route and paper orders.
4. `src/server/AGENTS.md`: added gotchas for partial unique index
   conflict predicates, unknown live cost basis, and filter bound
   activity cursors.
5. `src/server/AGENTS.md`: added related spec links for home
   dashboard, portfolio accounting, server paper trading, and token
   risk capture.

No new nested context file was created. The server area already has
its nested context file, and the client HTTP and boundary rules are
already covered at root. The root `server:start` comment still omits
the live sync worker by name; that omission is left flagged here
rather than rewritten in this phase.

## Phase 4: `/debug` (live wallet set returns 503)

Symptom: setting a syntactically valid wallet address failed in the
browser with `PUT /api/portfolios/live/wallet` returning 503
`LIVE_UNAVAILABLE`. Expected behavior was a queued sync result for
spec 0006 AC-4.

Reproduction: `work/debug-live.mts` called `createLiveService` with
the throwaway verify user and wallet
`11111111111111111111111111111112`. Before the fix it failed with
the database cause "there is no unique or exclusion constraint
matching the ON CONFLICT specification" on the `portfolio_jobs`
insert.

Root cause: the migration partial unique index predicate in
`drizzle/0007_live_wallet.sql` requires `dedupe_key IS NOT NULL`
plus the active status list. The service conflict target in
`src/server/live/service.ts` named only the active status list, so
Postgres rejected every job insert and the route masked the failure
as `LIVE_UNAVAILABLE`.

Fix: added `ACTIVE_LIVE_SYNC_DEDUPE_PREDICATE` in
`src/server/live/service.ts` with the `dedupeKey IS NOT NULL`
condition plus the active status list, and used that predicate for
the job insert conflict target. Added
`tests/live/job-conflict.test.ts`, which renders the exported
predicate and asserts both conditions are present.

Verification: the same service reproduction returned OK with a
queued job after the fix, then returned the same active job with
state running on a second call. The new single test file passed.
Sibling conflict targets were checked; the other targets are
nonpartial unique targets or have no target, so no matching partial
predicate mismatch was found.

## Phase 5: `/sync` (uncommitted on `main`, behind `origin/main` by 0)

SCOPE: 1 changed source file for sync purposes
(`src/server/live/service.ts`), with context and evidence reviewed
across features 22, 32, 33, and 15.

AGENTS_UPDATED:
- None by sync itself. The audit phase already added the partial
  unique index predicate gotcha to `src/server/AGENTS.md`, so the
  debug fix is covered without a duplicate edit.

SCOPE_RECONCILED:
- Feature 32 Status center: ticked the parent `Build it` item in
  `docs/scope/foundation.md` because every build sub item was
  already ticked and the code was present. `Verify it` stayed
  unticked because the verify verdict was BLOCKED, not PASS.
- Feature 22 Dashboard: `Review it` was already ticked in Phase 2.
  `Build it` stayed unticked because the bot, emergency stop, and
  strategy source sub item is still open. `Verify it` stayed
  unticked because the verdict was BLOCKED.
- Feature 33 Paper order preview: `Verify it` stayed unticked
  because the verdict was FAIL as written on the slippage bound
  wording. Build parent stayed unticked because two build sub items
  remain open.
- Feature 15 Portfolio and accounting: status stayed in-progress.
  The live wallet slice build bullet was already ticked, and the
  debug fix plus new predicate test are recorded here rather than
  used to claim a verify pass.

SPEC_STATUS_RECONCILED:
- None. Specs 0006, 0008, 0011, 0012, and 0018 already carry
  `In Progress`, matching their in-progress scope features.

STALE_SPECS:
- `docs/specs/0012-paper-order-preview.md`: AC-6 still asks for a
  server defined slippage bound value in the review, while the
  built model states zero swap fee and re-reads spot at confirm.
  This needs an architect pass to reconcile wording or model; sync
  did not edit spec content.

CONTEXT_GAPS:
- Root `AGENTS.md` still describes `server:start` as the Node server
  and market worker. The live sync worker is started by the same
  script and is documented in the server context, but the root
  comment was left flagged rather than rewritten during audit.

## Phase 6: gates, cleanup, and commit preparation

Cleanup completed before commit: deleted the two throwaway users
matching `takeover-smoke-%` (the API smoke user and
`takeover-smoke-verify2@example.com`) from the dev database, closed
the verify browser tab, stopped the port 3000 test server, and
removed the temporary reproduction and cleanup scripts from the
tree.

Final gates on the committed tree candidate:

1. `npm run test:logic`: 33 files passed, 247 tests passed.
2. `npx tsc --noEmit`: clean, exit 0.
3. `npx expo lint`: clean, exit 0.
4. `npm run server:build`: clean, exit 0.

The full diff was reviewed again before commit. Remaining known
issues stay open by design in the review findings and verify record:
dashboard realized P&L over held positions only, live client query
invalidation, unbounded live positions reads, masked live infra
errors, and missing live HTTP happy path rerun after the service
level debug proof. No push was made.
