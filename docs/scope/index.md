# Pump Pilot scope

Pump Pilot is an Android trading cockpit for individual Solana traders. It discovers tokens, explains risks, supports paper and live strategies, and keeps risky trading behind server-side controls.

**Build approach:** Tracer Bullet. Prove one real path through the mobile app, API, database, worker, and paper trading loop before expanding breadth.
**Workflow:** GA. Run `/check verify`, `/test`, a fresh model `/check review`, and `/document` for normal feature delivery.
**Development cost:** $0 per month. Run the mobile app, API, workers, Redis, and PostgreSQL locally. Use only free tiers for Expo and Solana RPC while developing. Do not publish to Google Play or add a store listing.

These are recommendations for an orderly build. Skip a workflow stage only when it does not fit the feature.

## At a glance

| # | Feature | Epic | Status |
|---|---------|------|--------|
| A | Expo mobile foundation | Foundation | existing |
| 1 | Workspace and build setup | Foundation | in-progress |
| 2 | Coding standards and tooling | Foundation | in-progress |
| 3 | Core data model | Foundation | in-progress |
| 4 | API foundation | Foundation | in-progress |
| 5 | Authentication and sessions | Foundation | in-progress |
| 6 | Mobile shell and navigation | Foundation | in-progress |
| 7 | Market discovery worker | Market | done |
| 8 | Token scanner | Market | in-progress |
| 9 | Token detail and scoring | Market | in-progress |
| 10 | Wallet tracking | Market | in-progress |
| 11 | Realtime market updates | Market | planned |
| 12 | Strategy configuration | Trading | planned |
| 13 | Strategy state machine | Trading | planned |
| 14 | Paper trading | Trading | in-progress |
| 15 | Portfolio and accounting | Trading | in-progress |
| 16 | Risk engine | Trading | planned |
| 17 | Emergency stop | Trading | planned |
| 18 | Copy trading | Trading | planned |
| 19 | Sniper engine | Trading | planned |
| 20 | PumpSwap routing | Trading | planned |
| 21 | Signer and live execution | Trading | planned |
| 22 | Dashboard and analytics | Product | in-progress |
| 23 | Settings and privacy | Product | planned |
| 24 | Push alerts | Product | planned |
| 25 | Observability and recovery | Operations | in-progress |
| 26 | Android build and distribution | Operations | in-progress |
| 27 | Controlled live release | Operations | planned |
| 28 | Privacy and legal surfaces | Deferred | planned |
| 29 | Team workspaces | Deferred | dropped |
| 30 | Settings appearance and About | Product | in-progress |
| 31 | Sign in and session screens | Foundation | in-progress |
| 32 | Status center | Foundation | in-progress |
| 33 | Paper order preview | Trading | in-progress |
| 34 | Alerts inbox and preferences | Product | in-progress |
| 35 | AI Bot tab shell | Foundation | in-progress |

## Epics

| Epic | Status rollup | Scope |
|------|---------------|-------|
| Foundation | 1 existing, 9 in-progress | [foundation.md](foundation.md) |
| Market | 1 done, 3 in-progress, 1 planned | [market.md](market.md) |
| Trading | 3 in-progress, 8 planned | [trading.md](trading.md) |
| Product | 3 in-progress, 2 planned | [product.md](product.md) |
| Operations | 2 in-progress, 1 planned | [operations.md](operations.md) |

## Deferred

- Privacy and legal surfaces: ship before public release, but after the core product loop.
- Team workspaces: dropped from the MVP because the chosen audience is individual traders.
- Shared global wallet history (from spec 0020): one trade history per address for all users. Revisit when per user copies measurably hurt the free RPC tier. Needs its own deletion and poisoning rules.
- Wallet tracking entry points beyond pasted addresses (from spec 0020): token screen watch button and similar. Add after the pasted address slice proves the sync path.
