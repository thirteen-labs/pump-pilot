# Market epic

## Slice 1: Discover and inspect tokens

### 7. Market discovery worker · done · assumed decision (spec 0004)

Detect and validate new Pump.fun tokens, store market snapshots, deduplicate events, and resume safely after restarts.

**Done when:** a new token reaches PostgreSQL once, malformed provider events are rejected, and worker restart does not replay completed events incorrectly.

- [x] Record implementation assumptions (spec): `/develop market discovery worker`

Spec [0004](../specs/0004-market-discovery-worker.md)

### 8. Token scanner · needs a decision

Show a live, filterable token feed with refresh, pagination, risk flags, stale state, and a paper buy action.

**Done when:** a user can inspect recent tokens and filter them without stale or malformed values reaching the screen.

- [ ] Design the token scanner (spec): `/architect token scanner`

### 9. Token detail and scoring · needs a decision · GA

Explain token metrics, wallet and creator context, hard rejection reasons, chart state, and a weighted score.

**Done when:** every score has a breakdown and no token with a hard rejection rule can appear approved for execution.

- [ ] Design token detail and scoring (spec): `/architect token detail and scoring`

### 10. Wallet tracking · needs a decision

Track selected wallets, calculate realized P&L and behavior metrics, and require enough history before copy trading.

**Done when:** wallet metrics are reproducible from persisted trades and are not ranked by unrealized profit or a recent streak alone.

- [ ] Design wallet tracking (spec): `/architect wallet tracking`

### 11. Realtime market updates · needs a decision

Use short lived WebSocket tickets, foreground-only connections, capped reconnect, event deduplication, and sequence recovery.

**Done when:** active app sessions stay synchronized, backgrounding closes the connection, and reconnect recovers without duplicate events.

- [ ] Design realtime market updates (spec): `/architect realtime market updates`
