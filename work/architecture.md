# Pump Pilot architecture

**Status:** Proposed

**Date:** 2026-12-06

## Summary

Pump Pilot will use an Android-first Expo mobile app, a modular Fastify backend, independent data and execution workers, and managed PostgreSQL and Redis services. The mobile app will be a control surface. It will never hold private keys or sign transactions.

Phase 1 keeps the current root app usable while adding the workspace structure around it. Live trading stays disabled until paper trading, accounting, risk controls, signer review, and controlled security testing pass.

## Product goals

Pump Pilot is a Solana trading cockpit with these core jobs:

- Discover new Pump.fun and PumpSwap tokens.
- Score tokens and track relevant wallets.
- Configure and monitor trading strategies.
- Run paper trades with accurate position accounting.
- Execute live trades only after explicit authorization.
- Enforce server-side risk limits and provide an emergency stop.
- Deliver fills, stops, and system alerts through push notifications.

## Architecture decisions

### Application shape

Use a monorepo containing the mobile app, API, workers, shared packages, tests, infrastructure, and documentation.

Start the mobile app in place, then move it to `apps/mobile` during the foundation phase. The API and worker code become a modular monolith rather than separate microservices.

Extract a separate service only for a measured bottleneck or a clear ownership boundary.

### Mobile app

Use:

- Expo SDK 58
- React Native 0.88
- React 19.3
- Expo Router
- React Compiler
- TypeScript strict mode
- TanStack Query
- Zustand
- Zod
- Expo SecureStore
- Expo Notifications

Expo Router owns navigation. Routes and layouts stay in `src/app`. Shared components, features, hooks, services, stores, and utilities stay outside that folder.

Keep Android as the target for Phase 1. The architecture must remain compatible with later iOS support.

### Backend

Use Fastify as the API server. Keep related behavior in modules:

- auth
- wallets
- integrations
- discovery
- intelligence
- strategies
- signals
- execution
- risk
- portfolio
- devices
- notifications
- audit

The API owns authentication, authorization, request validation, risk checks, order submission, portfolio reads, and WebSocket tickets. The mobile app does not call PostgreSQL or Redis directly.

### Workers

Run workers as separate deployable processes backed by the same API code and shared packages:

- discovery
- market data
- intelligence
- strategy
- execution
- risk
- notifications

Redis and BullMQ provide queues and retries. PostgreSQL remains the source of truth for durable state.

### Data

Use managed PostgreSQL for persistent data. Use Neon with one production branch and one staging branch.

Use the pooled database URL for normal API and worker connections. Use the direct database URL for migrations and administrative database work.

Use Redis only for cache and queue behavior. It is not a source of truth.

Use Drizzle for migrations and typed database access. Use Zod at mobile, API, and worker boundaries.

Use decimal strings or integer based minor units for prices, balances, exposure, fees, and profit and loss. Do not perform money calculations with floating point numbers.

### Realtime

Use authenticated short lived WebSocket tickets.

The mobile app should:

- Open realtime connections only while the app is active.
- Close connections when the app enters the background.
- Refetch and reconnect when the app becomes active.
- Reconnect with capped exponential backoff and jitter.
- Deduplicate events by type, identifier, and sequence.
- Use Expo Push as a fallback for critical events.

### Wallet and signing

The mobile app does not store private keys.

Use an isolated signing service for production. Signing is a server-side operation behind explicit policies:

- validate the current account and device session
- validate wallet ownership
- validate order parameters
- run pre-trade risk checks
- obtain live authorization where required
- create and sign the transaction
- submit it
- reconcile the on-chain result
- write an immutable audit record

Paper mode must not reach a signer or submit transactions.

### Risk and trading modes

Support three modes:

- observe: discovery and analytics only
- paper: simulated orders and positions
- live: real on-chain execution

Live mode is disabled by default. Every transition to live mode requires fresh authorization and server-side policy validation.

Before live trading, the system must enforce:

- maximum position size
- maximum wallet or account exposure
- daily loss limit
- minimum and maximum order size
- slippage limit
- strategy level limits
- emergency stop
- signer confirmation
- idempotency
- transaction reconciliation

An emergency stop cancels pending strategy work and blocks new live orders. Cancel or settle existing on-chain orders only according to the configured stop scope.

### Provider integrations

Keep provider details behind adapters with one common interface.

Initial priority:

1. Pump.fun for discovery and bonding curve execution
2. PumpSwap for routing and trading
3. Solana RPC and WebSocket infrastructure
4. Jupiter for routing support only
5. GMGN after API approval
6. Trojan and Axiom for research and optional approved integrations

No provider is assumed to be available. Discovery and execution adapters must validate provider responses and fail safely.

## Repository structure

The target structure is:

```text
pump-pilot/
├── apps/
│   ├── mobile/
│   └── api/
├── workers/
│   ├── discovery/
│   ├── market-data/
│   ├── intelligence/
│   ├── strategy/
│   ├── execution/
│   ├── risk/
│   └── notifications/
├── packages/
│   ├── database/
│   ├── shared-types/
│   ├── validation/
│   ├── provider-adapters/
│   ├── trading-engine/
│   ├── risk-engine/
│   └── accounting/
├── infrastructure/
├── tests/
├── docs/
└── work/
```

Mobile folders:

```text
apps/mobile/src/
├── app/
├── components/
├── features/
├── hooks/
├── services/
├── stores/
├── constants/
└── utils/
```

Keep route files thin. Put business behavior in features or services. Do not place API logic or wallet secret handling inside route components.

## Mobile routes

Target routes:

```text
src/app/
├── _layout.tsx
├── (auth)/
│   ├── _layout.tsx
│   ├── sign-in.tsx
│   └── sign-up.tsx
├── (tabs)/
│   ├── _layout.tsx
│   ├── index.tsx
│   ├── scanner.tsx
│   ├── wallets.tsx
│   ├── strategies.tsx
│   └── portfolio.tsx
├── token/[mint].tsx
├── strategy/[id].tsx
├── order/[id].tsx
└── modal/emergency-stop.tsx
```

Use protected route layouts for authenticated areas and live mode. Use typed Expo Router links and deep links.

## API boundaries

The first API surface should include:

| Area | Methods |
| --- | --- |
| Auth | sign up, sign in, refresh, sign out |
| Devices | register, list, remove |
| Account | profile, wallet list, risk settings |
| Tokens | scanner feed, token detail, score |
| Wallets | tracked wallets, metrics, copy rules |
| Strategies | list, create, update, enable, disable |
| Orders | paper or live order, order detail, cancel |
| Portfolio | positions, balances, trades, P&L |
| Realtime | create ticket |
| Emergency stop | activate, status |

All endpoints require authentication except public health and status endpoints. Live mutation endpoints require live mode authorization and active risk approval.

## Security controls

- Use proven auth libraries and secure refresh token rotation.
- Store refresh tokens in SecureStore with Android Keystore protection.
- Keep access tokens short lived.
- Use TLS for all network traffic.
- Validate every mobile, API, and worker payload with Zod or equivalent schemas.
- Apply authorization checks at the API layer, not only in the UI.
- Scope all user data reads and writes to the authenticated account.
- Redact secrets and private key material from logs.
- Record auth, wallet, strategy, order, signer, and emergency stop actions in an audit log.
- Add rate limits to auth and trading endpoints.
- Use idempotency keys for order submission and cancellation.
- Keep live trading behind feature flags and explicit fresh authorization.
- Add application error tracking and structured logs.

## Deployment

During development, keep the entire system local and use no paid infrastructure:

- run the Fastify API locally
- run workers locally or in Docker Compose
- run Redis locally
- use the Neon free tier for PostgreSQL or run PostgreSQL locally
- use Expo Free for Android builds and OTA updates
- use the Helius Free tier or public RPC only within free limits
- use the emulator or sideload an APK instead of publishing through Google Play
- use Sentry Free for initial error reporting

Do not add paid hosting or store setup until the user approves a production budget.

For a later production release, deploy the API and workers as separate containers. Use serverless containers for request traffic only and persistent containers for market and execution workers.

## Development plan

Use Tracer Bullet development. Complete one thin vertical slice at each stage before expanding the feature set.

### Phase 1: Foundation

Build the app and platform foundation:

1. Create pnpm and Turborepo workspace configuration.
2. Move the Expo app to `apps/mobile` with `git mv`.
3. Create `apps/api` and the initial database package.
4. Configure environment files and deployment profiles.
5. Configure EAS build settings and create a development build.
6. Add a secure auth flow with refresh token handling.
7. Build the tab shell and dark theme.
8. Add a dashboard with clearly labeled mock data.
9. Add the API client, TanStack Query, Zod schemas, and centralized error handling.

Exit criteria:

- The Android app installs from EAS.
- An authenticated session persists across app restart.
- The app can call a health endpoint.
- Dashboard, scanner, wallets, strategies, and portfolio routes exist.
- Lint, typecheck, and Expo doctor pass.

### Phase 2: Data and scanner

Build one live data path:

1. Create PostgreSQL migrations for users, devices, tokens, metrics, wallets, and wallet observations.
2. Add Redis and the worker queue.
3. Build the Solana RPC adapter.
4. Build the Pump.fun discovery worker.
5. Store token and market snapshots.
6. Add scanner list, detail, refresh, pagination, empty, loading, and error states.
7. Publish live events to the mobile WebSocket ticket flow.

Exit criteria:

- New token data appears in the API and mobile scanner.
- Data is validated before it reaches the UI.
- Realtime reconnect and deduplication work.
- The worker can be stopped and restarted without corrupting state.

### Phase 3: Intelligence

Add explainable scoring:

1. Define the token score inputs and rejection rules.
2. Build wallet metric collection and smart wallet scoring.
3. Store score breakdowns and risk flags.
4. Add token detail metrics and chart support.
5. Add copy-trading configuration only after wallet scoring is stable.

Exit criteria:

- Every token result includes a score breakdown.
- Hard rejection rules are enforced.
- The UI explains which risk flags blocked or reduced a score.

### Phase 4: Strategy engine

Build strategy configuration and paper signals:

1. Add strategy entities and versioned configuration.
2. Build sniper, copy, take profit, stop loss, and trailing exit rules.
3. Add Zod validated strategy editor screens.
4. Add strategy start, stop, pause, and disable state transitions.
5. Publish strategy signals and lifecycle events.

Exit criteria:

- Strategy changes create immutable versions.
- Invalid states cannot execute.
- Strategy lifecycle events can be replayed.

### Phase 5: Paper execution

Build paper trading before native execution:

1. Implement the paper order executor.
2. Implement position lots, cost basis, realized P&L, and unrealized P&L.
3. Add order and position detail routes.
4. Build portfolio exposure calculations.
5. Reconcile paper fills against simulated or replayed market data.

Exit criteria:

- Paper balances and positions reconcile.
- Restarting the app does not lose server state.
- Paper data is clearly labeled.
- Paper mode cannot submit a transaction.

### Phase 6: Risk and operations

Complete the operational safety layer:

1. Implement server-side risk limits.
2. Implement circuit breakers and daily loss reset behavior.
3. Build emergency stop confirmation and scope.
4. Add push notification channels and device registration.
5. Add audit records and structured alerting.
6. Run paper trading replay and failure tests.

Exit criteria:

- Every live mutation passes pre-trade risk checks.
- Emergency stop blocks new live orders.
- Fill, stop, and risk alerts arrive on Android.
- Critical failures leave an auditable trail.

### Phase 7: Live execution

Enable live trading only after signer and security work:

1. Build Pump.fun and PumpSwap transaction adapters.
2. Build and isolate the transaction signer.
3. Add live quote confirmation.
4. Submit with idempotency keys.
5. Poll or subscribe for final on-chain status.
6. Reconcile positions and transaction receipts.
7. Add fresh live mode authorization.
8. Perform security and failure testing.

Exit criteria:

- Live mode is disabled by default.
- The signer cannot accept a transaction that bypassed risk checks.
- Every submitted order reaches a reconciled terminal state.
- No unresolved critical security findings remain.

### Phase 8: Controlled release

Prepare the production environment:

1. Deploy the API and workers.
2. Configure backups and restore testing.
3. Configure monitoring and alerts.
4. Create signed Android builds.
5. Test Expo Updates and rollback.
6. Create the store listing and staged rollout.
7. Enable live trading for one controlled account.
8. Observe results before wider access.

## Testing strategy

Use these test layers:

- unit tests for scoring, accounting, state transitions, and risk rules
- integration tests for API routes and database repositories
- worker tests for retries and duplicate event handling
- simulation tests for strategies and paper execution
- Android E2E tests with Maestro
- security tests for authentication, authorization, signer policies, and secret handling
- deployment tests for migrations, restart recovery, OTA rollback, and backup restore

Critical cases include:

- duplicate order submission
- worker restart during execution
- stale or malformed market data
- database timeout
- Redis outage
- WebSocket disconnect
- push token failure
- app downgrade or mid-session update
- signer timeout
- partial transaction confirmation
- emergency stop during an active strategy
- live mode authorization expiration

## Implementation order

Build in this order:

1. Workspace and mobile foundation
2. API health and authentication
3. Mobile shell and mock dashboard
4. Database and migrations
5. Discovery and scanner
6. Token intelligence
7. Strategy configuration
8. Paper trading and accounting
9. Risk engine and emergency stop
10. Push notifications
11. Isolated signer and live execution
12. Deployment and controlled release

Do not begin Pump.fun or PumpSwap live execution before paper trading and accounting are stable.

## Consequences

Positive:

- The mobile app remains simple and user facing.
- Private keys stay outside the mobile app.
- Trading and market behavior can be tested without real funds.
- API and worker boundaries allow independent deployment later.
- PostgreSQL provides durable accounting and audit data.

Negative:

- The monorepo adds workspace and build configuration work.
- Neon, Redis, workers, and a signer service add operational dependencies.
- Paper mode and live mode require separate, carefully enforced code paths.
- Native SDK changes may require a new Android build instead of an OTA update.

## Open decisions

- Choose the managed secret and signer service provider.
- Confirm the production Neon pool settings and minimum compute size.
- Confirm Redis provider and queue durability settings.
- Decide whether the isolated signer runs with a hardware backed key or managed enclave.
- Confirm the exact emergency stop scope.
- Decide the production chart library after a chart performance test.
- Define the supported Android API range and minimum device requirements.

## Primary references

- Expo SDK 58: https://docs.expo.dev/versions/v58.0.0/
- Expo Router: https://docs.expo.dev/router/introduction/
- Expo SecureStore: https://docs.expo.dev/versions/v58.0.0/sdk/securestore/
- Expo Notifications: https://docs.expo.dev/push-notifications/overview/
- EAS Build: https://docs.expo.dev/build/introduction/
- EAS Update: https://docs.expo.dev/eas-update/introduction/
- Expo monorepos: https://docs.expo.dev/guides/monorepos/
- Fastify: https://fastify.dev/docs/latest/
- Solana developers: https://solana.com/developers
- Pump.fun public docs: https://github.com/pump-fun/pump-public-docs
