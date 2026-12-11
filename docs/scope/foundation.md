# Foundation epic

## Foundation

### A. Expo mobile foundation · existing

An Expo SDK 58 app already provides a root layout, basic home screen, theme hooks, and shared themed components.

**Done when:** the existing app remains runnable at the repository root as the single npm project.

Code in `src/app/`, `src/components/`, `src/constants/`, and `src/hooks/`.

### 1. Workspace and build setup · in-progress

Create the monorepo without moving the Expo app from the repository root, and prepare the API, worker, package, test, and infrastructure boundaries.

**Done when:** the workspace installs cleanly, the mobile app and API both start, and Android, lint, typecheck, and Expo doctor checks pass.

Development must work with Docker Compose and an Android emulator or sideloaded APK. It must not require a paid cloud service or Google Play account.

- [x] Decide the stack and workspace shape (spec): `/architect workspace and build setup`
- [ ] Scaffold from the decision: `/develop workspace and build setup`
- [ ] Verify it: `/check verify workspace and build setup`
- [ ] Test it: `/test workspace and build setup`
- [ ] Review it (fresh model): `/check review workspace and build setup`
- [ ] Document it: `/document workspace and build setup`

Status note (2026-12-11 audit, updated same day): the monorepo shape was superseded by the single-package Expo monolith (spec [0003](../specs/0003-unified-frontend-server-monolith.md)); app, API, and worker start from the root package; `expo-doctor` passes 20/20. `docker-compose.yml` now provides the local PostgreSQL (host runs the server/app via npm), and `eas.json` adds development/preview/production profiles (preview resolves APK + EAS-managed credentials via `eas-cli config`). The scaffold box stays unticked until an Android emulator/dev-build run verifies the full Done-when on device.

Spec [0001](../specs/0001-workspace-and-build-setup.md)

### 2. Coding standards and tooling · in-progress

Capture the current conventions and enforce lint, typecheck, formatting, testing, and Expo dependency compatibility.

**Done when:** a fresh checkout has one documented setup path and all project checks run consistently.

- [x] Capture conventions and tooling: `/audit` — root `AGENTS.md` plus nested auth/server context files exist (2026-12-11 audit); `expo lint`, `tsc --noEmit`, and `npm run test:logic` (175 tests) are the enforced gates. A formatter config and Expo doctor in CI remain open.

### 3. Core data model · in-progress

Define users, devices, tokens, market snapshots, wallets, strategies, orders, positions, trades, risk decisions, and audit records.

**Done when:** the schema can support discovery, paper accounting, strategy recovery, live reconciliation, and audit history without a breaking redesign.

- [ ] Design the core data model (spec): `/architect core data model`
- [x] Partial schema shipped from feature specs: market tokens/events (0001–0002), users and auth sessions with verification/reset challenges (0003), worker checkpoints, and mint risk capture columns (0004, spec [0019](../specs/0019-token-risk-capture.md)). Wallets, strategies, orders, positions, trades, risk decisions, and audit tables are still owed; the server paper tables are designed in spec [0018](../specs/0018-server-paper-trading.md).

### 4. API foundation · in-progress

Create the Fastify server, shared response shapes, validation boundary, authentication middleware, database access, and health endpoints.

**Done when:** the API is testable locally and rejects malformed or unauthorized requests consistently.

- [x] Design the API foundation (spec): `/architect API foundation` — decided differently in spec [0003](../specs/0003-unified-frontend-server-monolith.md): no Fastify. Expo Router API routes plus a custom Node server (`scripts/serve.ts`) host 18 routes (auth, health, tokens/pricing) with Zod contracts, session guard middleware, rate limiting, and Drizzle access. The Fastify wording above is superseded by spec 0003.

### 5. Authentication and sessions · in-progress · GA

Provide secure sign up, sign in, refresh, sign out, and session recovery for one individual account.

**Done when:** a session survives restart, refresh is rotated, sign out clears sensitive state, and a stolen or expired session is rejected.

- [x] Design authentication and sessions (spec): `/architect authentication and sessions` (spec [0017](../specs/0017-authentication-service.md): self-hosted email+password per spec 0010, scrypt hashes, opaque rotating tokens, dev-outbox mailer until a real provider is configured)
- [x] Build the auth service: register, email verification, sign in, refresh rotation with reuse detection, session list/revoke, sign out, password reset — 12 routes under `src/app/api/auth/**`, migration `0003_auth.sql`. Verified by unit tests plus a 30-check live smoke against the local DB (`work/smoke-auth.mjs`).
- [x] Build it: the mobile screens and secure storage are feature #31 and consume `src/features/auth/contracts.ts` unchanged. Shipped 2026-12-10: `(auth)` route group + `/sessions` + `/auth/reset` landing, SecureStore-backed session storage, hydration/refresh, route guard, Settings account row. Session survives restart via stored refresh token; sign-out clears storage + query cache. Verified by logic tests and a live client-layer smoke (`work/smoke-auth-client.ts`); on-device tap-through pending a development build.

### 6. Mobile shell and navigation · in-progress

Build the Android route shell, protected layouts, bottom tabs, safe areas, loading states, and live mode guards.

**Done when:** a signed-in user can reach the main product areas and an unauthenticated or unapproved live mode user cannot reach protected actions.

- [x] Design it (spec): `/architect mobile shell and navigation`
- [ ] Build it: `/develop mobile shell and navigation`
  - [x] Obsidian tokens and Inter typography (AC-1, AC-6)
  - [x] Five Expo Router tab shells and navigation (AC-2, AC-3)
  - [x] Token detail and paper preview route shells (AC-4, AC-5, AC-8)
  - [ ] Android accessibility and surface validation (AC-6, AC-7)
- [ ] Verify it: `/check verify mobile shell and navigation`
- [ ] Test it: `/test mobile shell and navigation`
- [ ] Review it (fresh model): `/check review mobile shell and navigation`
- [ ] Document it: `/document mobile shell and navigation`

Spec [0002](../specs/0002-mobile-ui-foundation.md)

### 31. Sign in and session screens · in-progress · GA

Build the mobile account entry, verification, recovery, and session management screens. Keep public Discover available, and require a server confirmed session for private account and trading actions.

**Done when:** account creation reaches a verified session, recovery returns to sign in, protected navigation restores its destination safely, and users can review or revoke other sessions without exposing credentials.

**Spec**: [0010](../specs/0010-authentication-screens/index.md)

- [x] Design sign in and session screens (spec): `/architect sign in and session screens`
- [x] Build it: `/develop sign in and session screens` (spec [0010](../specs/0010-authentication-screens/index.md) steps 2–4)
  - [x] Add the auth route group, session hydration, route guards, sign in, account creation, and email verification (**AC-1** to **AC-3**, **AC-5**, **AC-6**, **AC-9**, **AC-10**). `src/app/(auth)/{sign-in,create-account,verify-email}.tsx`, `AuthProvider` hydration + root `AuthGuard`, SecureStore session storage (`src/features/auth/`).
  - [x] Add account recovery, reset link handling, and safe error states (**AC-4**, **AC-5**, **AC-10**, **AC-11**). `recover-account` + `reset-password` + `/auth/reset` landing; token held in memory only, stripped from the route on arrival; generic copy per the spec error table (`src/features/auth/client.ts`).
  - [x] Add Settings entry, protected session list, remote revocation, sign out, and session cleanup (**AC-6** to **AC-11**). Settings Account row → Sign in / Sessions; `/sessions` guarded, confirmation panels, server-confirmed-only removal and sign-out; query cache cleared when the session ends.
- [ ] Verify it: `/check verify sign in and session screens`
- [x] Test it: `/test sign in and session screens` (44 logic tests under `tests/auth/`: client error mapping, session storage expiry and hydration plan, navigation allowlist and guard decision table; plus 10 data-api command tests under `tests/services/`; part of the 175 test logic suite)
- [x] Review it (fresh model): `/check review sign in and session screens` (findings in `docs/reviews/2026-12-11-main.md`; verdict Changes requested, 0 blockers, 4 majors; same model family as author in this harness, so independence is limited)
- [ ] Document it: `/document sign in and session screens`

### 32. Status center · in-progress · GA

Show service health, device connectivity, and sanitized personal activity in one mobile Status area. Keep Server and Network public, and require a session for Activity.

**Done when:** users can distinguish device, API, and dependency health; signed in users can filter and page safe events; failed sources appear stale or unavailable without hiding healthy sections.

**Spec**: [0011](../specs/0011-status-center.md)

- [x] Design the Status center (spec): `/architect Status center`
- [ ] Build it: `/develop Status center`
  - [x] Add public health aggregation and safe component probes (**AC-2**, **AC-10**, **AC-11**). `GET /api/health/status` returns API/database/market-worker/Solana RPC states with a 3s probe deadline and per-caller rate limiting; no raw errors are exposed.
  - [x] Build the Status route with device connectivity, API reachability, refresh lifecycle, and explicit states (**AC-1**, **AC-3**, **AC-7**, **AC-8**). `/status` screen: Server + Network sections, 30s foreground refresh, retained-but-stale values after a failed refresh.
  - [ ] Add the authenticated merged Activity feed, filters, cursor paging, and sanitized detail (**AC-4**, **AC-5**, **AC-6**, **AC-9**, **AC-11**). Authentication now exists end to end (#5 service + #31 screens shipped 2026-12-10); still blocked on the owning signal/execution/risk event contracts that would feed the activity stream. The placeholder copy is fixed (2026-12-11): signed-out users see Sign in required, signed-in users see an honest No activity yet state naming the missing server paper trading feed (spec [0018](../specs/0018-server-paper-trading.md)). Update (2026-12-11): the signed-in Activity feed now reads server paper order history (latest 5 rows with retry/loading/empty states, verified live in the web build after a UI buy); filters, cursor paging, and the signal/execution/risk event contracts remain owed.
  - [ ] Link Status from Settings and handle partial failures, stale data, and privacy boundaries (**AC-1**, **AC-4**, **AC-8**, **AC-9**, **AC-10**). Settings link, partial-failure and stale handling done; the signed-in Activity feed now expires the local session on definitive server rejection and the root layout clears the query cache on session end (filters/paging still owed).
- [ ] Verify it: `/check verify Status center` (pending the Activity feed; Server/Network sections verified live earlier)
- [x] Test it: `/test Status center` (health probe logic in `tests/status/probes.test.ts`, part of the 204 test logic suite; screen-level GA verify still owed)
- [x] Review it (fresh model): `/check review Status center` (findings in `docs/reviews/2026-12-11-main-paper-wiring.md`; verdict Changes requested, 0 blockers, 3 majors; fresh subagent session, same harness model family, independence limited)
- [ ] Document it: `/document Status center`

### 35. AI Bot tab shell · in-progress

The fifth tab shipped as a shell only: static Paused/Paper mode labels and a Bot controls are not available yet message (src/app/(tabs)/ai-bot.tsx, spec [0009](../specs/0009-ai-bot-page.md)). Decision (2026-12-11): keep the placeholder tracked here instead of a new top level feature; no control surface goes live until strategy configuration (#12), the state machine (#13), risk (#16), and emergency stop (#17) exist. The static labels must never read as live server state, per spec 0009 AC-2.

- [x] Ship the placeholder tab shell with honest unavailable copy (spec 0009)
- [ ] Build the cockpit sections as owning contracts land (#12, #13, #16, #17)
