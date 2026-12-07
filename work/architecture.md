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

Keep the Expo app, `src/`, and its `package.json` at the repository root. Add the API under `apps/api`, with workers and shared packages in their own root workspace directories. The API and worker code become a modular monolith rather than separate microservices.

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

Use Pump.fun and PumpSwap program events over Solana RPC and WebSocket as the canonical source for discovery and event tracking. Pump.fun's public repository documents its protocol, IDL, and SDKs, but does not publish a general public market data API. Do not confuse third party feeds with an official Pump.fun API or rely on undocumented interfaces.

**Approved outbound boundary:** The server may connect to PostgreSQL and Solana RPC only. The mobile app uses the Pump Pilot server and never connects to RPC directly. The third party providers below are research notes, not approved integrations; do not call or expose their data unless this boundary is explicitly changed.

| Provider | Intended role | Free access and fit |
| --- | --- | --- |
| Pump.fun and PumpSwap | Canonical launch, bonding curve, migration, and pool events. | Official protocol docs, IDL, and SDKs are available. Build and operate the event indexer; this is not a hosted market data feed. |
| Solana RPC / Helius | Canonical event ingestion and independent verification. | Helius Free currently lists 1M monthly credits, 10 requests/second, and standard WebSocket subscriptions. WebSocket stream data consumes credits. It supplies infrastructure, not Pump-specific normalized token feeds, so Pump event decoding, deduplication, and recovery remain ours. Treat the free tier as a development limit, not an uptime commitment. |
| PumpPortal | Optional low-effort Pump.fun creation and migration feed. | Its documented `subscribeNewToken` and `subscribeMigration` WebSocket streams are free. Token/account trade streams cost 0.01 SOL per 10,000 messages. The key setup is coupled to a wallet, and PumpPortal says its API key contains that wallet's encrypted private key. Its terms grant a personal limited license and prohibit distributing or permitting third parties to use the interface or its contents unless expressly authorized. Do not use it as a product-facing dependency without written permission and an isolated, empty integration wallet. It has no historical data, no devnet feed, and no continuity guarantee. |
| GeckoTerminal | Optional low-rate pool, quote, liquidity, trade, and candle enrichment. | Its public API is approximately 10 calls/minute and caches endpoints for one minute. Current Solana DEX listings include both `pump-fun` and `pumpswap`; live pool lookups return price, reserve, trade, and volume fields. This is useful after a pool is visible, not a real-time creation stream or authoritative execution quote. Review data reuse terms before exposing results to app users. |
| Birdeye | Optional new-listing and market-data enrichment. | The Standard package is currently $0 with 30,000 monthly compute units and 1 request/second. Its new-listing endpoint is marked Standard-accessible, supports Solana's `meme_platform_enabled` filter for platforms such as Pump.fun, and costs 25 units per request. That allows at most about 1,200 such calls/month if no units are spent elsewhere. The free package has no WebSocket access, so it is not a continuous low-latency feed. Terms limit use of the account to your own account and restrict third-party access; obtain clarification before serving its data through a multi-user app. |
| DEX Screener | Optional manual research or candidate for separately approved enrichment. | Its API documents token, pair, and search lookups, but the reviewed docs do not state those endpoints' free limits. Terms prohibit making the API available to third parties and prohibit building a product whose primary purpose competes with DEX Screener. Do not integrate or redistribute its data without written confirmation that the planned use is allowed. |
| GMGN | Optional read only source for supplementary market quotes, token research metrics, trending tokens, and candlestick data. | Official Agent API documentation describes these capabilities and requires an API key. Verify zero-cost access, approval, rate limits, and data reuse terms before any integration. Do not use its trading features or request signing keys. |
| Axiom | Manual research and product comparison for token discovery, wallet tracking, and trading workflow. | Treat as a user research tool only. No official developer data API was found in the reviewed documentation. |
| Trojan | Manual product comparison for trading workflow and token research. | Treat as a user research tool only. The reviewed official documentation describes its Telegram bot and terminal, not a developer data API. |
| Jupiter | Routing support if a later product decision requires it. | Optional. Do not make it a dependency for discovery or paper trading. |

**Recommendation (research checked 2026-12-06):** Keep direct on-chain event ingestion as the primary path, using a free Solana RPC/WebSocket tier and the official Pump IDL/SDK. It avoids dependence on a third-party market feed and gives the server a verifiable source for creations, trades, and migrations. The other provider evaluations below are reference research only and are outside the approved outbound boundary. Do not integrate PumpPortal, GeckoTerminal, Birdeye, DEX Screener, or GMGN unless a later decision explicitly permits them.

The project has a zero cost constraint. Do not integrate a paid service or add a provider dependency until its costs and access terms are confirmed to fit that limit. Keep all external data behind adapters, validate provider responses, track source and update time, and fail safely. Treat third-party data as informational and never use a cached quote as the live execution price. Paper trading must remain usable without any optional market data provider.

## Repository structure

The target structure keeps the mobile app at the repository root:

```text
pump-pilot/
├── apps/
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
├── work/
├── src/
├── assets/
├── app.json
└── package.json
```

Mobile source folders at the repository root:

```text
src/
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
2. Keep the Expo app at the repository root and add workspace configuration around it.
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
- PumpPortal Data API: https://pumpportal.fun/data-api/real-time
- PumpPortal FAQ: https://pumpportal.fun/FAQ
- PumpPortal terms: https://pumpportal.fun/legal
- Helius pricing: https://www.helius.dev/pricing
- Helius WebSocket: https://www.helius.dev/docs/rpc/websocket
- GeckoTerminal API documentation: https://api.geckoterminal.com/docs/v2
- GeckoTerminal Solana DEX list: https://api.geckoterminal.com/api/v2/networks/solana/dexes
- Birdeye pricing: https://data.birdeye.so/docs/guides/payment/pricing.md
- Birdeye new listings: https://data.birdeye.so/docs/data-api/tokenmarket-list/get-defi-v2-tokens-new-listing.md
- Birdeye terms: https://data.birdeye.so/docs/resources/terms.md
- DEX Screener API reference: https://docs.dexscreener.com/api/reference.md
- DEX Screener API terms: https://docs.dexscreener.com/api/api-terms-and-conditions.md
- GMGN Agent API: https://docs.gmgn.ai/index/gmgn-agent-api
- GMGN data API cooperation page: https://docs.gmgn.ai/index/cooperation-api-data-crawling-ip-whitelist
- Axiom product site: https://axiom.trade/
- Trojan on Solana documentation: https://docs.trojanonsolana.com/
- Trojan Terminal documentation: https://docs.trojan.com/
