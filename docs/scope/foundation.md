# Foundation epic

## Foundation

### A. Expo mobile foundation · existing

An Expo SDK 58 app already provides a root layout, basic home screen, theme hooks, and shared themed components.

**Done when:** the existing app remains runnable at the repository root while workspace configuration is added around it.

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

Spec [0001](../specs/0001-workspace-and-build-setup.md)

### 2. Coding standards and tooling

Capture the current conventions and enforce lint, typecheck, formatting, testing, and Expo dependency compatibility.

**Done when:** a fresh checkout has one documented setup path and all project checks run consistently.

- [ ] Capture conventions and tooling: `/audit`

### 3. Core data model · needs a decision

Define users, devices, tokens, market snapshots, wallets, strategies, orders, positions, trades, risk decisions, and audit records.

**Done when:** the schema can support discovery, paper accounting, strategy recovery, live reconciliation, and audit history without a breaking redesign.

- [ ] Design the core data model (spec): `/architect core data model`

### 4. API foundation · needs a decision

Create the Fastify server, shared response shapes, validation boundary, authentication middleware, database access, and health endpoints.

**Done when:** the API is testable locally and rejects malformed or unauthorized requests consistently.

- [ ] Design the API foundation (spec): `/architect API foundation`

### 5. Authentication and sessions · needs a decision · GA

Provide secure sign up, sign in, refresh, sign out, and session recovery for one individual account.

**Done when:** a session survives restart, refresh is rotated, sign out clears sensitive state, and a stolen or expired session is rejected.

- [ ] Design authentication and sessions (spec): `/architect authentication and sessions`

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
