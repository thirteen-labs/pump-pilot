# Market epic

## Slice 1: Discover and inspect tokens

### 7. Market discovery worker · done · assumed decision (spec 0004)

Detect and validate new Pump.fun tokens, store market snapshots, deduplicate events, and resume safely after restarts.

**Done when:** a new token reaches PostgreSQL once, malformed provider events are rejected, and worker restart does not replay completed events incorrectly.

- [x] Record implementation assumptions (spec): `/develop market discovery worker`

Spec [0004](../specs/0004-market-discovery-worker.md)

### 8. Token scanner · in-progress · read only slice

Show a read only token feed with search, discovery time filters, refresh, pagination, and clear feed status.

**Done when:** a user can inspect recent tokens and filter them without malformed values reaching the screen, refresh failures preserve and identify the last loaded feed, and pagination remains deduplicated.

- [x] Build the first read only scanner slice from the current API contract.
- [x] Verify it: `/check verify token scanner` — live server + browser confirmation on 2026-12-10 (real rows render in `/discover`, detail tap loads, zero console errors; see `work/progress-2026-12-10.md`).
- [x] Test it: `/test token scanner` — `tests/market/api.test.ts`, `feed-utils.test.ts`, `worker.test.ts` pass in `npm run test:logic`.
- [ ] Review it (fresh model): `/check review token scanner`

Risk flags and paper buy remain deferred until their risk and paper trading data sources are designed. See [Discover page](discover.md) and [spec 0007](../specs/0007-token-scanner.md).

### 9. Token detail and scoring · in-progress · GA

Explain token metrics, wallet and creator context, hard rejection reasons, chart state, and a weighted score.

**Done when:** every score has a breakdown and no token with a hard rejection rule can appear approved for execution.

- [x] Design token detail and scoring (spec): `/architect token detail and scoring` — spec [0015](../specs/0015-token-discovery-signals.md) ships explainable discovery signals over stored fields first; a weighted score waits until the worker captures liquidity/holder/authority data.
- [x] Build the discovery-signals breakdown on token detail (present/caution/missing/unknown per stored field; untracked data labeled unknown; no aggregate verdict).
- [x] Capture each token's bonding-curve account at ingestion and read live spot price from its reserves (spec [0016](../specs/0016-bonding-curve-pricing.md)); token detail shows the spot estimate and an explicit "Graduated" state once the curve completes. Pre-capture rows were backfilled via the verified PDA derivation (`npm run db:backfill-bonding-curves`).
- [x] Creator history over the discovered set: `?creator=` query with exact count, signal, and tappable token list on token detail (spec 0016).
- [x] Capture authority state in the worker (spec [0019](../specs/0019-token-risk-capture.md)): mint authority, freeze authority, and supply from the parsed mint account at ingestion (migration `0004_token_risk_capture.sql`); legacy rows backfilled 8/8 via `npm run db:backfill-token-risk`. Token detail signals now report revoked vs retained authorities; uncaptured rows stay unknown.
- [x] Capture holder concentration excluding the bonding-curve vault (spec [0019](../specs/0019-token-risk-capture.md) follow-up): vault ATA derivation verified on chain 5/5 (`work/probe-holder-vault.ts`; Pump.fun vaults are Token-2022 ATAs, exclusion by address). Worker captures top-holder share (bps) + accounts-returned at ingestion (migration `0006_token_holders.sql`); legacy rows backfilled 8/8. Token detail reports the share at capture; uncaptured rows stay unknown.
- [ ] Capture true holder counts, then add the weighted score and hard rejection rules. Counts stay unknown with the blocker named on screen: standard RPC caps largest-accounts at 20, so true counts need an indexer decision (spec 0019 follow-up).

### 10. Wallet tracking · in-progress

Track selected wallets, calculate realized P&L and behavior metrics, and require enough history before copy trading.

**Done when:** wallet metrics are reproducible from persisted trades and are not ranked by unrealized profit or a recent streak alone.

- [x] Design wallet tracking (spec): `/architect wallet tracking`

Spec [0020](../specs/0020-wallet-tracking.md)

- [x] Build it: `/develop wallet tracking`
  - [x] Migration, shared contracts, and pure metrics derivation with portion events (**AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**)
  - [x] Tracked wallet service and sync worker subject with completion snapshot rebuild (**AC-1**, **AC-2**, **AC-3**, **AC-7**, **AC-8**, **AC-9**, **AC-10**)
  - [x] API routes behind the shared limiter with contract tests (**AC-1**, **AC-6**, **AC-7**)
  - [x] Watch list and wallet detail screens with trade drill down (**AC-5**, **AC-6**, **AC-8**)
  - [x] End to end proof on the production build, metrics recomputed from saved trades (**AC-2**, **AC-4**, **AC-5**)
- [x] Verify it: `/check verify wallet tracking` — production API smokes ALL PASS, browser detail screen opened with zero console errors (2026-12-11); poison/cap/conflict and snapshot retention covered by gated stateful tests
- [x] Test it: `/test wallet tracking`
- [x] Review it (fresh model): `/check review wallet tracking`
- [x] Document it: `/document wallet tracking`

### 11. Realtime market updates · needs a decision

Use short lived WebSocket tickets, foreground-only connections, capped reconnect, event deduplication, and sequence recovery.

**Done when:** active app sessions stay synchronized, backgrounding closes the connection, and reconnect recovers without duplicate events.

- [ ] Design realtime market updates (spec): `/architect realtime market updates`
