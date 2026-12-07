# Pump Pilot feature development plan

**Status:** Proposed

**Date:** 2026-12-06

## Summary

This document turns the Pump Pilot architecture into an ordered feature plan. P0 features are required for the first usable version. P1 features expand the product after the core workflow is reliable.

Development follows vertical slices. Each feature should include its API, mobile screen, persistence, validation, failure behavior, and tests before it is considered complete.

## Development rules

- Keep development at $0 per month.
- Run PostgreSQL, Redis, API, workers, and Android tooling locally.
- Use free tiers only and stop work when a free limit is reached.
- Do not create a Google Play listing or production store build during development.
- Build paper trading before live trading.
- Keep live mode off by default.
- Keep private keys and signing outside the mobile app.
- Use the server for authorization and risk checks.
- Use Zod to validate API, WebSocket, and worker payloads.
- Store durable state in PostgreSQL.
- Keep local UI state in Zustand.
- Keep server state in TanStack Query.
- Use decimal strings or integer minor units for money.
- Persist every strategy and order state transition.
- Make order submission idempotent.
- Reconcile every live order against the on-chain result.
- Treat malformed or stale market data as unsafe.

## P0 Foundation features

### 1. Workspace and build setup

Create the pnpm and Turborepo workspace with the mobile app, API, workers, shared packages, tests, infrastructure, and documentation.

Development work:

1. Keep the Expo app and its package at the repository root.
2. Keep the existing theme and reusable components working while adding workspace configuration.
3. Create `apps/api`.
4. Create shared workspace configuration for the API, workers, and packages.
5. Add environment files for local, preview, staging, and production.
6. Configure EAS development and production profiles.
7. Configure Android package identifiers and deep link scheme.
8. Add lint, typecheck, Expo doctor, and test commands.

Done when:

- The workspace installs with pnpm.
- The mobile app starts from the repository root.
- One API health endpoint is reachable.
- Android lint and typecheck pass.
- A development build installs on Android.

### 2. Authentication

Create sign up, sign in, token refresh, sign out, and session recovery.

Development work:

- Build auth routes and layouts.
- Use a proven server auth implementation.
- Keep refresh tokens in Expo SecureStore.
- Keep access tokens short lived.
- Add refresh token rotation.
- Add device identity and session records.
- Clear all sensitive query and local state on sign out.
- Add auth loading, expired session, invalid credentials, and network failure states.

Done when:

- A user can register and sign in.
- Session state survives app restart.
- Refresh works without exposing secrets in the query cache.
- Sign out removes local sensitive state.
- Stolen or invalid sessions are rejected.

### 3. Mobile route shell

Create the authenticated Expo Router shell for the main product areas.

Routes:

- sign in
- sign up
- dashboard
- scanner
- wallets
- strategies
- portfolio
- token detail
- strategy editor
- order detail
- settings
- emergency stop modal

Development work:

- Add protected route layouts.
- Add bottom tabs for Android.
- Preserve safe areas and Android gesture navigation.
- Reuse theme colors and spacing.
- Add loading, empty, error, stale, and offline states.
- Protect live mode routes at the UI and API layers.

Done when:

- All planned routes compile.
- Authenticated and unauthenticated users see the correct route trees.
- Live mode routes are unavailable unless authorized.
- Deep links open the correct route.

### 4. API client and server state

Create one API client and consistent data flow for all screens.

Development work:

- Add a timeout enabled fetch wrapper.
- Add bearer token injection.
- Retry only safe and idempotent requests.
- Normalize API errors.
- Add Zod response schemas.
- Use TanStack Query for server state.
- Use Zustand for filters, drafts, selections, and transient UI state.
- Mark cached data stale after an offline or reconnect period.
- Never put auth tokens in the query cache.

Done when:

- Every API response is validated.
- A malformed balance or order cannot render as valid.
- Mutations show loading, success, and failure states.
- Offline data is visible but mutations are disabled.

## P0 Trading data features

### 5. Pump.fun discovery

Detect newly created Pump.fun tokens and relevant transaction activity.

Development work:

- Build the Solana RPC adapter.
- Subscribe to relevant token creation and trading events.
- Normalize provider events into shared types.
- Store token records, market snapshots, and discovery timestamps.
- Deduplicate repeated events.
- Persist the last processed event sequence.
- Resume safely after worker restart.

Done when:

- A new token appears in the scanner without manual entry.
- Duplicate events do not create duplicate records.
- Restart does not replay a completed market event incorrectly.
- Malformed provider data is rejected.

#### Optional research sources

Use Pump.fun and PumpSwap on chain activity as the baseline. GMGN may be considered for supplementary quotes, token research metrics, trending tokens, and candlestick data only after zero cost access and reuse terms are verified. Keep it read only and optional. Axiom is a manual reference for discovery, wallet tracking, and trading workflow. Trojan is a manual reference for trading workflow and token research. Neither is an app data integration unless an official developer API is verified.

Development work:

- Record data source and update time for market values.
- Keep provider data optional and validate it before display.
- Do not use undocumented endpoints, trading APIs, or copied sessions.

Done when:

- Core paper trading and discovery work without GMGN, Axiom, or Trojan.
- No paid or unapproved data provider is required.
- External data is identified by its source and update time.

### 6. Token scanner

Present discovered tokens in a fast, filterable mobile feed.

Development work:

- Build the paginated scanner API.
- Add filters for age, liquidity, score, volume, and risk status.
- Add pull to refresh and infinite scrolling.
- Show score, confidence, key metrics, and risk flags.
- Add loading, empty, stale, and error states.
- Add a quick paper buy action.

Done when:

- The scanner updates while the app is active.
- Filters are combined without stale server results.
- Every token result has a valid normalized value or is hidden.
- Paper buy is clearly labeled and cannot submit a transaction.

### 7. Token detail

Explain the market data and score for one token.

Development work:

- Build token detail API and route.
- Show price, liquidity, market value, volume, holder distribution, and creator history.
- Show score components and hard rejection reasons.
- Use a safe chart fallback while chart data is unavailable.
- Show paper position and live position separately.
- Add open position, watchlist, and paper buy actions.

Done when:

- A token cannot appear as approved if a hard rejection rule failed.
- Missing chart data does not break the screen.
- Score values include their data source and update time.
- Position actions obey paper or live mode.

### 8. Token scoring

Build an explainable weighted score and hard rejection engine.

Development work:

- Implement liquidity and market depth scoring.
- Implement transaction activity scoring.
- Implement holder distribution scoring.
- Implement wallet quality scoring.
- Implement creator history scoring.
- Implement momentum and launch age scoring.
- Implement normalized 0 to 100 output.
- Persist score components and rejection reasons.

Initial thresholds:

- 80 to 100: high priority research candidate
- 65 to 79: watchlist
- 45 to 64: weak opportunity
- below 45: reject

Hard rejection should apply independently of the score for:

- unsafe mint or freeze authorities
- insufficient liquidity
- unacceptable simulated sale impact
- excessive holder concentration
- suspicious creator or linked wallet activity
- unverifiable token metadata
- failed transaction simulation
- unsupported or unsafe Token 2022 extensions

Done when:

- Every score has a persisted breakdown.
- Hard rejection rules are tested independently.
- Rejected tokens cannot receive an approved execution signal.
- Threshold changes create a strategy or model version.

## P0 Wallet and portfolio features

### 9. Wallet tracking

Track selected Solana wallets and calculate useful historical metrics.

Development work:

- Add wallet registration and removal.
- Resolve wallet labels and cluster observations.
- Calculate realized P&L.
- Calculate win rate.
- Calculate trade count and average holding period.
- Calculate maximum drawdown.
- Calculate average profit and average loss.
- Reject rankings based only on unrealized P&L or a recent streak.
- Require minimum history before copy trading is enabled.

Done when:

- Wallet metrics are reproducible from persisted trades.
- Insufficient history is clearly labeled.
- Wallet ownership and data scope are enforced by the API.

### 10. Portfolio and accounting

Track paper and live positions, cash, fees, lots, P&L, and exposure.

Development work:

- Store position lots and cost basis.
- Calculate realized P&L on closed lots.
- Calculate unrealized P&L from the latest validated price.
- Calculate wallet, token, and strategy exposure.
- Separate paper and live accounting.
- Persist trade history and transaction receipts.
- Reconcile repeated fills and partial fills.
- Never use floating point money calculations.

Done when:

- Paper balances reconcile after buys, sells, fees, and partial fills.
- A repeated fill cannot change the position twice.
- Live positions match reconciled on-chain state.
- Realized and unrealized P&L are clearly labeled.

### 11. Dashboard

Provide one mobile summary of the account and active trading state.

Development work:

- Show paper or live operating mode.
- Show daily loss and exposure.
- Show bot status.
- Show active strategies.
- Show open positions.
- Show recent signals.
- Show latest execution events.
- Add an emergency stop control.
- Show stale and offline state prominently.

Done when:

- The dashboard reflects server state.
- Paper and live balances cannot be confused.
- Emergency stop remains available during app load failures.
- Stale data is labeled with the last successful sync time.

## P0 Strategy and risk features

### 12. Strategy configuration

Create versioned, validated trading strategies.

Development work:

- Build strategy entities and configuration versions.
- Add early launch, stop loss, take profit, trailing exit, and copy rules.
- Validate all numeric limits and required fields with Zod.
- Add create, edit, enable, pause, disable, and stop actions.
- Persist every state transition.
- Prevent invalid transitions after a worker restart.

Done when:

- Strategy edits create an immutable version.
- Invalid configuration is rejected before saving.
- State transitions are replayable.
- A disabled strategy cannot create new signals.

### 13. Strategy state machine

Move a discovered token through a durable execution lifecycle.

States:

```text
DISCOVERED
ENRICHING
RISK_SCREENING
SCORED
SIGNAL_APPROVED
RISK_APPROVED
ORDER_PENDING
EXECUTING
POSITION_OPEN
EXIT_SIGNAL
CLOSING
CLOSED
```

Development work:

- Persist every transition and reason.
- Add idempotency keys to each order step.
- Recover the state after worker restart.
- Prevent duplicate order submission.
- Add terminal failure states and retry policy.

Done when:

- Restarting a worker resumes known states.
- A duplicate event cannot create a second order.
- Every terminal state has an audit record.
- Failed transitions expose a safe reason in the API.

### 14. Paper trading

Provide safe simulated orders and exits.

Development work:

- Implement simulated buy and sell orders.
- Use replayed or approved market prices.
- Calculate slippage and fees consistently.
- Update positions and cash.
- Add paper fills, rejects, cancellations, and order history.
- Prohibit paper mode from reaching signer or submission code.

Done when:

- Paper fills reconcile exactly.
- Paper mode works for automated strategies.
- Paper mode produces no on-chain transaction.
- Paper and live mode share UI affordances but not execution code.

### 15. Risk engine

Enforce server-side limits before a trade or strategy is approved.

Development work:

- Add maximum position size.
- Add maximum account exposure.
- Add maximum wallet exposure.
- Add daily loss limit.
- Add minimum and maximum order size.
- Add slippage limit.
- Add strategy level limits.
- Add rate limits and concurrent order limits.
- Add circuit breakers.
- Persist the rejection reason and policy version.

Done when:

- A bypassed mobile request is rejected by the API.
- Each risk rejection is explained.
- Daily loss resets only through the approved process.
- A risk policy change takes effect for new orders without restarting.

### 16. Emergency stop

Allow the user to stop trading immediately.

Development work:

- Add a prominent confirmation modal.
- Add emergency stop scope.
- Block new live orders.
- Prevent strategies from approving new signals.
- Cancel pending strategy work according to scope.
- Publish a stop status and audit event.
- Require fresh authorization to resume.

Done when:

- Activated stop blocks new live orders immediately.
- Confirmation shows exactly what will be stopped.
- Existing on-chain positions remain unchanged unless the scope says otherwise.
- Resume requires explicit server authorization.

### 17. Push notifications

Alert users about fills, stops, risks, and system state.

Development work:

- Register an Expo push token after sign in.
- Create Android trading and system notification channels.
- Register devices with platform and app version.
- Add notification worker delivery.
- Remove invalid device registrations.
- Route notification taps to token, order, strategy, or settings screens.
- Provide an in-app alert list when permission is denied.

Done when:

- Fills and emergency stop events reach an active Android device.
- Invalid Expo push tokens are pruned.
- Tapping a notification opens the relevant route.
- The app does not depend on push as its only realtime signal.

## P1 Intelligence and automation features

### 18. Copy trading

Mirror selected wallet activity with independent risk and sizing rules.

Development work:

- Add source wallet selection.
- Add fixed or proportional sizing mode.
- Add copy buy and copy sell settings.
- Add maximum trade and daily exposure.
- Add minimum wallet score.
- Reject or resize trades with insufficient liquidity.
- Support paper copy trading before live copy trading.

Done when:

- A copied trade is traceable to the source wallet event.
- Copy trade size always honors configured limits.
- Insufficient liquidity prevents the trade.
- Live copy trading requires the live authorization policy.

### 19. Sniper engine

Enter only tokens that pass discovery, scoring, risk, and execution checks.

Development work:

- Create strict launch qualification rules.
- Verify mint and freeze authorities.
- Inspect Token 2022 extensions.
- Verify liquidity and simulated sale impact.
- Build a quote and transaction preview.
- Require risk approval before transaction construction.
- Add assisted approval and autonomous policy modes.

Done when:

- A sniper signal cannot pass a hard rejection rule.
- Assisted mode requires user approval.
- Autonomous mode remains within the persisted strategy policy.
- Duplicate launch events cannot create duplicate entries.

### 20. PumpSwap discovery and routing

Support PumpSwap discovery and routing after bonding curve data is stable.

Development work:

- Add the PumpSwap adapter.
- Normalize PumpSwap pool events.
- Build quote requests and provider fallback behavior.
- Keep Jupiter as routing support rather than the sole source of truth.
- Validate provider limits and slippage.

Done when:

- A quote includes the source, route, price, and slippage.
- Quote failure returns a safe reject state.
- Provider mismatch is detected before submission.

## P1 Execution and operations features

### 21. Live transaction execution

Build real Solana order execution only after paper and risk phases pass.

Development work:

- Build Pump.fun transaction adapters.
- Build PumpSwap transaction adapters.
- Move private signing to an isolated signer service.
- Simulate every transaction before submission.
- Add live quote confirmation and slippage preview.
- Add idempotency keys.
- Submit and poll or subscribe for on-chain status.
- Reconcile terminal success and failure states.
- Write immutable audit records.

Done when:

- Live mode is disabled by default.
- The signer rejects transactions that bypass risk.
- Every order has one terminal on-chain result.
- Positions reconcile after success, partial fill, timeout, or failure.

### 22. Signer and wallet security

Protect production signing operations.

Development work:

- Add wallet ownership verification.
- Isolate the signing service.
- Use a managed secret or hardware backed key provider.
- Require device session validation.
- Require live authorization for live transactions.
- Record signer decisions and policy versions.
- Redact keys and signatures from application logs.
- Rotate signer credentials.

Done when:

- The mobile app contains no private key material.
- A stolen device session cannot authorize a trade.
- Signer policy is audited.
- Critical security findings are resolved.

### 23. Settings

Give the user control over risk, providers, notifications, sessions, and live mode.

Development work:

- Add risk limit settings.
- Add provider status and integration controls.
- Add notification preferences.
- Add account session and device management.
- Add live mode activation and revocation.
- Add app version and environment status.
- Provide clear confirmation for destructive actions.

Done when:

- Risk changes require server validation.
- Session removal invalidates the device.
- Live mode cannot be enabled accidentally.
- Provider outages are visible in the app.

### 24. Realtime and app lifecycle

Keep the app synchronized only while useful and only with valid state.

Development work:

- Request short lived WebSocket tickets.
- Connect only while app state is active.
- Close on background or inactive state.
- Reconnect with capped exponential backoff and jitter.
- Resume with the last event sequence.
- Deduplicate events.
- Refresh auth after a 401.
- Rely on push for critical events outside the active session.

Done when:

- Backgrounding closes the WebSocket.
- Returning to the app refetches then reconnects.
- Repeated events do not duplicate UI or server state.
- Dead realtime connections do not hide push alerts.

## P1 Release features

### 25. Android build and distribution

Prepare installable development and production builds.

Development work:

- Configure app icon and splash assets.
- Configure Android adaptive icon.
- Configure package name and signing.
- Build development APKs with EAS.
- Build production App Bundles.
- Configure OTA update channels.
- Verify native modules require a binary update.

Done when:

- Development builds install on Android.
- Production builds are signed and reproducible.
- OTA updates do not change native permissions or modules unexpectedly.
- Update rollback has been tested.

### 26. Observability and operations

Make failures visible and recoverable.

Development work:

- Add structured logs.
- Add error reporting.
- Add worker and queue metrics.
- Add API latency and error metrics.
- Add database health and Redis health checks.
- Add migration status.
- Add alerts for live order, signer, risk, and worker failures.
- Add backup and restore procedures.

Done when:

- A failed live order produces a traceable alert.
- Worker health is visible.
- Database and Redis outages are handled safely.
- A restore has been tested.

### 27. Controlled live release

Release live trading in stages after all P0 and P1 safety features pass.

Development work:

- Deploy the API and workers.
- Run migrations and verify rollbacks.
- Configure production secrets.
- Run security review.
- Run replay and failure tests.
- Create signed Android release.
- Enable live mode for one controlled account.
- Observe fills, P&L, risk decisions, and emergency stop behavior.
- Expand access only after the observed period passes.

Done when:

- No unresolved critical security findings remain.
- Paper and live accounting reconcile.
- Emergency stop is reliable.
- Live mode approval is explicit and auditable.
- Monitoring and rollback are operational.

## Feature dependencies

The main development path is:

```text
Workspace
  -> Authentication
  -> Mobile shell
  -> API client
  -> Discovery
  -> Scanner
  -> Token scoring
  -> Wallet tracking
  -> Strategy engine
  -> Paper trading
  -> Portfolio accounting
  -> Risk engine
  -> Emergency stop
  -> Push notifications
  -> Signer
  -> Live execution
  -> Controlled release
```

Do not build live execution or autonomous trading as an early feature. Those features depend on validated discovery, accounting, state recovery, and risk enforcement.

## Testing plan

Every feature should include:

- unit tests for pure rules and calculations
- API integration tests
- database migration tests
- mobile loading, success, empty, and error states
- retry and duplicate event tests
- worker restart tests
- authorization tests
- malformed data tests
- offline behavior tests

Trading features also require:

- paper fill replay
- partial fill handling
- duplicate order handling
- stale quote handling
- signer timeout handling
- on-chain confirmation timeout
- emergency stop during an active order
- live mode authorization expiry
- restart during every order state

## Release sequence

### Release 1

- workspace
- authentication
- mobile shell
- mock or read-only dashboard
- API client

### Release 2

- discovery
- scanner
- token detail
- token scoring
- wallet tracking

### Release 3

- strategy configuration
- strategy state machine
- paper trading
- portfolio accounting

### Release 4

- risk engine
- emergency stop
- push notifications
- replay and failure testing

### Release 5

- copy trading
- sniper engine
- live transaction execution
- signer security
- controlled live release

## Open implementation choices

- Confirm the signer service and key provider.
- Confirm the managed Redis and Neon providers.
- Choose the chart library after Android performance testing.
- Confirm the minimum Android API level.
- Confirm provider fallback and timeout limits.
- Define the exact emergency stop scope.
- Decide whether live copy trading follows live sniper activation or ships separately.
