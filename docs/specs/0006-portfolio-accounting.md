# 0006. Portfolio and accounting

**Date**: 2026-12-07
**Status**: In Progress

## Summary

You get separate paper and live portfolio views backed by an immutable activity ledger. The server calculates cost basis and profit from executed activity, and shows unknown values rather than inventing them. Paper accounting ships first, then live wallet tracking and supported token values.

## Context

> ⚠️ Premise note: Portfolio access depends on an authentication and session design, and paper accounting depends on a paper fill contract. Neither has an accepted spec yet. The portfolio APIs must not be exposed until authentication identifies the owner, and paper fills must not be integrated until their stable identifiers and transaction boundary are agreed.

The portfolio must reconcile repeated paper fills and finalized wallet activity while keeping simulated and observed positions separate. Users need to understand their holdings, history, cost basis, and profit or loss without treating missing chain history or unsupported prices as known facts.

The current database has market discovery tables but no portfolio ledger or durable portfolio jobs. The existing API patterns use validated inputs, cursor pagination, and a consistent JSON error shape. The app is mobile first and uses Expo Router.

**UI-first slice**: the mobile Portfolio tab ships before authentication and the backend. It offers a Paper/Live toggle with empty paper positions and activity states and a locked Live wallet state. It makes no network requests and shows no balances, cost basis, or profit until real data exists.

## Requirements

**User stories**:
* As a trader, I want paper and live activity kept separate so that simulated results cannot be mistaken for wallet holdings.
* As a trader, I want cost basis and profit or loss to show what is known so that missing history does not create misleading totals.
* As a trader, I want to track a public wallet without giving the app permission to sign or submit transactions.

**Acceptance criteria**:
* **AC-1**: Each authenticated owner has one Paper portfolio and one Live portfolio. Positions and history for one mode never include activity from the other mode.
* **AC-2**: Each executed paper fill, including a partial fill, and its ledger entries commit in one database transaction. An identical retry is a no op. Reuse of a source key with different values returns an explicit integrity error.
* **AC-3**: Positions, FIFO cost basis, realized profit or loss, and unrealized profit or loss derive from the immutable ledger. Swap fees affect acquisition cost or sale proceeds. Network fees remain separately visible in SOL. Transfers do not realize profit or loss. Unknown basis remains unknown.
* **AC-4**: A user can set one public wallet address on the Live portfolio and sync finalized SPL token activity available from the configured RPC. The app never signs or submits a transaction. Incomplete history and unrecognized movements are shown as unknown where their amounts can be recovered.
* **AC-5**: Supported Pump bonding curve and PumpSwap reserves provide spot marks in SOL. Marks older than one minute are stale and queue a deduplicated refresh. Unsupported assets remain unpriced.
* **AC-6**: The app shows mode separated positions and paginated activity for fills, swaps, transfers, and fees. Activity can be filtered by asset. Empty reads return HTTP 200. Missing local token metadata falls back to a shortened mint.
* **AC-7**: Live sync and price refresh use durable PostgreSQL jobs. Only one live sync runs per portfolio, a new sync is accepted at most once per minute, and failed jobs retry no more than five times with exponential backoff.
* **AC-8**: Every API request is scoped to the authenticated subject. The client cannot supply an owner identifier. Audit events for portfolio mutations are retained for 90 days and omit wallet addresses and transaction details.
* **AC-9**: Deleting a portfolio removes its wallet address, ledger entries, and portfolio jobs. The operation is idempotent and returns HTTP 204. Audit events remain until their 90 day retention expires.

## Options considered

### Option 1: Store current balances and update them on every activity

Maintain a balance and profit summary for each asset, updating it when a fill or wallet event arrives.

**Pros**:
* Reads are simple and fast.
* The first paper trading view needs less ledger processing.

**Cons**:
* Retries and partial failures can make stored totals disagree with activity.
* Reconstructing FIFO basis or investigating a discrepancy is difficult.
* Paper and live behavior can drift as separate update paths grow.

### Option 2: Use one immutable ledger with separate portfolio records

Record each paper fill or live chain movement as exact signed asset quantities. Derive positions and accounting from that ledger, with shared calculation rules and distinct Paper and Live portfolios.

**Pros**:
* Retries, reconciliation, and history use the same source of truth.
* Paper and Live remain separate without duplicating accounting rules.
* Unknown basis and unrecognized movements can be represented honestly.

**Cons**:
* FIFO calculations and history queries need careful indexing and tests.
* Live history recovery and durable jobs add worker and operational complexity.

### Option 3: Keep separate accounting implementations for paper and live

Give paper fills and wallet tracking separate tables and calculation services, joining them only in the user interface.

**Pros**:
* Each ingestion path can fit its own source format.
* A paper only prototype could be delivered with little live tracking code.

**Cons**:
* Matching accounting behavior across both modes becomes ongoing work.
* Shared history and reconciliation require extra conversion and join logic.

## Decision

**Chosen option**: Option 2: Use one immutable ledger with separate portfolio records.

Use PostgreSQL and Drizzle for portfolio records, exact ledger entries, latest price marks, durable jobs, and minimal audit events. Use the existing Solana RPC for live wallet history and reserve reads. Use TanStack Query for mobile server state, with the existing `fetch` API transport. Build and verify the paper path first, then add live tracking and valuation.

## Rationale

The ledger is the authoritative record, so a repeated fill cannot silently alter a balance and a position can be reconstructed when a sync resumes. One calculation path keeps FIFO and fee treatment consistent, while separate portfolio records make cross mode mixing structurally preventable.

The existing stack already provides PostgreSQL, Drizzle, Expo Router API routes, and Solana RPC. Durable PostgreSQL jobs fit the current single server design and avoid adding a queue service. TanStack Query is a proportionate client addition for cursor paging, request deduplication, and sync mutation state. Its caching does not replace server side accounting or make optimistic balance changes.

## Feature design

**Data model sketch**:

* `Portfolio`
  * `id`: UUID primary key.
  * `owner_subject`: required authenticated subject, stored as text until the authentication design defines its database relationship.
  * `mode`: required `paper` or `live`.
  * `wallet_address`: nullable, allowed only for Live.
  * `lifecycle_state`: `active` or `deleting`. `sync_state`: `not_started`, `queued`, `running`, `ready`, `incomplete`, or `failed`.
  * `last_sync_requested_at` and `last_synced_at`: live sync timestamps.
  * `created_at` and `updated_at`: required timestamps.
  * Unique constraint on `(owner_subject, mode)`. Create records lazily on the first authenticated read or mutation.
* `PortfolioLedgerEntry`
  * `id`: UUID primary key. `portfolio_id`: required foreign key to `Portfolio`.
  * `source_kind`: `paper_fill` or `live_chain`. `source_key`: stable fill or chain event key. `entry_index`: deterministic index for multiple asset movements from one source event.
  * `source_fingerprint`: hash of canonical source values used to detect a changed retry.
  * `activity_type`, `normalized_mint`, `source_mint`, `token_decimals`, `quantity_delta_atomic`, and `occurred_at`: required activity and exact signed token movement. Quantities are exact integer strings in the API, stored as `NUMERIC(20,0)`.
  * `value_sol_lamports` and `swap_fee_lamports`: nullable exact integers on the token trade entry only. Null means the value is unknown, not zero. A network fee is a separate `network_fee` entry with a negative SOL quantity, so it is counted once and remains visible.
  * `correction_of_entry_id`: nullable self reference for an explicit compensating entry. A correction has its own unique source key and does not edit the original entry.
  * Unique constraint on `(portfolio_id, source_kind, source_key, entry_index)`. A matching fingerprint is a no op; a different fingerprint is an integrity error.
* `PortfolioPriceMark`
  * `normalized_mint`: primary key, shared across portfolios.
  * `source_kind`: supported Pump bonding curve or PumpSwap source.
  * `sol_reserve_lamports`, `token_reserve_atomic`, `token_decimals`, and `observed_at`: required exact reserve inputs and mark time.
  * The mark is not user owned and is not deleted with a portfolio.
* `PortfolioJob`
  * `id`: UUID primary key. `portfolio_id`: nullable foreign key for portfolio scoped work.
  * `job_type`, `dedupe_key`, `status`, `attempt_count`, `available_at`, `lease_until`, `created_at`, and `updated_at`: required durable job fields.
  * `payload` and `last_error_code`: nullable, with payloads limited to required work identifiers, the last committed live signature cursor, and non sensitive error details.
  * Deduplicate active price refreshes by normalized mint and active syncs by portfolio.
* `PortfolioAuditEvent`
  * `id`: UUID primary key. `owner_subject`: required authenticated subject. `portfolio_id`: nullable foreign key with `ON DELETE SET NULL`.
  * `event_type` and `created_at`: required. Event types are `wallet_address_set`, `sync_requested`, and `portfolio_deleted`. Retain for 90 days, then purge.
  * Do not store wallet addresses, transaction details, or ledger payloads.
* Positions and realized or unrealized profit are derived values, not stored records. Ledger entries are append only during normal operation. Deleting a portfolio is the explicit whole portfolio data deletion path.

Normalize wrapped SOL to SOL for accounting while retaining `source_mint` on each entry. Use local token metadata when available. Otherwise, display a shortened mint. There is no cash balance panel or tax report.

**Accounting rules**:

* FIFO means first in, first out. Order available acquisition units by `occurred_at`, then stable source key and entry index.
* A SOL acquisition basis is its gross SOL consideration plus swap fees. Sale proceeds are gross SOL consideration less swap fees. Record each network fee once as a separate negative SOL movement, outside trade profit or loss.
* A sale consumes FIFO units. If any consumed units have unknown basis, profit or loss for that portion is unknown. Do not replace missing values with zero or a market estimate.
* An outgoing transfer consumes FIFO units without realizing profit or loss. An incoming transfer has unknown basis. If a sale or outgoing transfer exceeds known acquired units because history is incomplete, represent the unmatched units with unknown basis so quantities reconcile without inventing a cost.
* An acquisition that cannot be valued in SOL, incomplete wallet history, and recoverable but unrecognized activity use unknown basis. Exact token quantities and SOL lamports are never represented as JavaScript floating point values.
* For a supported mark, derive spot price in SOL per whole token as `(SOL reserve lamports × 10^token decimals) / (token reserve atomic units × 10^9)`. Derive a holding value in lamports as `(holding atomic units × SOL reserve lamports) / token reserve atomic units`. For Pump bonding curves, use the on chain virtual reserves. For PumpSwap, use the pool vault reserves for the token and wrapped SOL. This is a spot mark, not an exit quote or a price impact estimate.
* Keep calculations exact with integer or rational arithmetic. Format token amounts to their mint decimals and SOL amounts to nine decimal places, rounding half up only for display. A mark becomes stale when it is more than 60 seconds old.

**Source event contracts**:

* Each paper partial execution is a separate fill with a unique, stable `fillId`. The internal writer receives `fillId`, `side`, `tokenMint`, `tokenQuantityAtomic`, `grossSolLamports`, `swapFeeSolLamports`, `networkFeeLamports`, and `executedAt`. The canonical fingerprint includes all these fields. The source key is `fillId`. Entry index 0 is the token movement and carries the gross SOL value and swap fee. Entry index 1 is the SOL trade movement. If the simulated execution has a network fee, entry index 2 is a separate negative SOL movement. Write the fill and all entries in the same database transaction. A mismatch returns internal error `LEDGER_SOURCE_CONFLICT`.
* For live tracking, enumerate finalized signatures for the wallet through `getSignaturesForAddress`, paging backward until the RPC returns no earlier available signature. Fetch each transaction at finalized commitment. Decode exact integer token amounts from pre and post token balances, and get decimals from transaction metadata or the mint account. Never use floating point UI amount fields. Deduplicate by signature, outer instruction index, inner instruction index, and activity type. Give movements within that event deterministic entry indexes ordered by normalized mint and movement direction.
* Commit each transaction's ledger movements and the last processed signature cursor in one database transaction. Only finalized data is committed. A worker restart resumes from the committed cursor. An RPC history boundary, unavailable transaction, or unparseable token delta marks the sync incomplete and never creates an estimated movement.
* Record parseable but unsupported wallet movements as `unknown` activity with unknown basis. Record the network fee once as a negative SOL movement only when the tracked wallet is the transaction fee payer. Do not charge a fee paid by another wallet.
* For Pump bonding curves, use the supported account's virtual SOL and token reserves. For PumpSwap, use validated pool vault reserves for the token and wrapped SOL. A PumpSwap mark is supported only after the routing decision defines its pool and account layouts. Reject invalid or unsupported account data and keep the asset unpriced.
* A ledger correction is a new compensating entry linked by `correction_of_entry_id`, with a unique correction source key and activity type `correction`. It reverses only the affected quantities and known values. Replaying the same correction is a no op.

**State transitions**:

* Live sync: `not_started → queued → running → ready | incomplete`.
* Transient worker failure: `running → retry_wait → queued → running`.
* After five failed attempts: `running → failed`. A later request may queue a new job after the one minute request limit.
* A second sync request while a job is active returns that existing job. Changing the wallet while a sync is active returns `409 SYNC_IN_PROGRESS`. Validate wallet input as a 32 byte Solana public key encoded in base58. Do not verify address ownership or request a signature.
* Price refresh: `queued → running → completed`, or `queued → running → retry_wait → queued`; terminal failure follows the five attempt limit.
* Count five total attempts, including the first claim. On each failed attempt before the fifth, wait 5, 10, 20, then 40 seconds. Give each claim a 60 second lease. Claim jobs transactionally with PostgreSQL row locking and `SKIP LOCKED`. An expired lease can be reclaimed, and each claim consumes an attempt. After the fifth failed or expired attempt, set the job to `failed` and release its active deduplication key.
* The worker locks the portfolio row before committing ledger entries and verifies `lifecycle_state = active`. Deletion marks the portfolio `deleting`, cancels unclaimed jobs, waits for any ledger commit holding the row lock, then removes the portfolio, its ledger, and its portfolio jobs in one transaction. A worker that sees `deleting` stops without writing. Global price marks and their independent refresh jobs remain.
* Purge audit events daily when `created_at` is earlier than the current time minus 90 days.

**API surface**:

All routes require an authenticated session. Responses use the existing `{ error: { code, message } }` envelope for errors. Cursor lists default to 25 items and allow at most 100.

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/portfolios/{mode}` | GET | `mode`: `paper` or `live`; `limit`: optional integer; `cursor`: optional opaque cursor | `positions`, `nextCursor`, `syncState`; position fields are `normalizedMint`, `sourceMint`, `tokenDecimals`, `quantityAtomic`, `quantity`, `costBasisStatus`, `knownCostBasisSol`, `unknownBasisQuantityAtomic`, `realizedPnlStatus`, `realizedPnlSol`, `marketValueSol`, `unrealizedPnlStatus`, `unrealizedPnlSol`, `priceStatus`, and `priceObservedAt` | Authenticated subject | `400 INVALID_QUERY`, `400 INVALID_CURSOR`, `401 UNAUTHENTICATED`, `503 PORTFOLIO_UNAVAILABLE` |
| `/api/portfolios/{mode}/history` | GET | `mode`; `limit`; `cursor`; optional validated `assetMint` | `activity`, `nextCursor`; each item has `id`, `activityType`, `normalizedMint`, `sourceMint`, `quantityDeltaAtomic`, `valueSolLamports`, `swapFeeLamports`, `timestamp`, and basis status | Authenticated subject | `400 INVALID_QUERY`, `400 INVALID_CURSOR`, `401 UNAUTHENTICATED`, `503 PORTFOLIO_UNAVAILABLE` |
| `/api/portfolios/live/wallet` | PUT | `walletAddress`: required public address | `jobId`, `syncState`; stores the address and queues or returns the current sync | Authenticated subject | `400 INVALID_WALLET_ADDRESS`, `401 UNAUTHENTICATED`, `409 SYNC_IN_PROGRESS`, `429 SYNC_RATE_LIMITED`, `503 PORTFOLIO_UNAVAILABLE` |
| `/api/portfolios/live/sync` | POST | No body | `jobId`, `syncState`; returns the active job if one exists | Authenticated subject | `401 UNAUTHENTICATED`, `429 SYNC_RATE_LIMITED`, `503 PORTFOLIO_UNAVAILABLE` |
| `/api/portfolios/{mode}` | DELETE | `mode`: `paper` or `live` | No body | Authenticated subject | `401 UNAUTHENTICATED`, `503 PORTFOLIO_UNAVAILABLE` |

`GET` positions are ordered by normalized mint ascending. History is ordered by `occurred_at` descending, then entry ID descending. Both use an opaque base64url cursor containing the last sort key. The server validates the cursor and scopes its query to the authenticated subject and mode. Cursors do not grant access to another portfolio. Limits default to 25 and range from 1 to 100.

Position amounts are decimal strings, never JSON floating point numbers. `costBasisStatus`, `realizedPnlStatus`, and `unrealizedPnlStatus` are `known`, `partial`, or `unknown`. A known value is a SOL decimal string; it is null when wholly unknown. `marketValueSol` is null for an unpriced asset. `priceStatus` is `fresh`, `stale`, or `unpriced`. `positions` is always an array, and `nextCursor` is null when there is no next page. History includes separate `network_fee` rows with a negative SOL quantity.

`GET` returns HTTP 200 for an empty portfolio. `assetMint` filters history by normalized mint, so wrapped SOL activity is grouped with SOL while retaining its source mint. A valid changed wallet address queues a sync and returns HTTP 202, subject to the one minute rate limit. Repeating `PUT` with the same address is idempotent and returns the active or most recent sync without creating another job. A different address during an active sync returns HTTP 409 without changing the address. `POST` during an active sync returns its job with HTTP 202. A request inside the one minute cooldown after a completed or failed sync returns HTTP 429 with a retry delay and creates no job. The cooldown timestamp is set only when a new job is accepted. `DELETE` returns HTTP 204 whether or not a portfolio existed.

Paper trading calls an internal ledger writer in the same database transaction that commits the executed fill. Each partial execution has a stable fill identifier. The fill source contract must be agreed in the Paper trading spec before integration.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Read positions | Owner and mode | Authenticated subject from the server session, plus the `mode` path parameter |
| Read positions | Token quantity and remaining known or unknown basis | Sum of ledger quantity deltas and FIFO acquisition entries for that portfolio |
| Read positions | Realized profit or loss and its status | FIFO units consumed by sale entries, sale SOL consideration, swap fees, and known or unknown basis quantities |
| Read positions | Unrealized value and profit or loss and their status | Latest supported reserve mark, remaining token units, and remaining known or unknown FIFO basis |
| Read positions | Stale, unpriced, or unknown basis label | `observed_at`, supported mark source, ledger basis fields, and `Portfolio.sync_state` |
| Read history | Activity type, quantity, swap fee, network fee, and event time | Immutable ledger entries; network fees are separate negative SOL movements |
| Read history | Display name and symbol | Local token metadata when available, otherwise shortened `source_mint` |
| Set wallet or sync | Wallet owner | Authenticated subject, never a client supplied owner identifier |
| Set wallet or sync | Address and job status | Validated request address, `PortfolioJob` state, and `Portfolio.sync_state` |
| Refresh price | Reserve ratio and mark age | Supported Pump or PumpSwap reserve accounts read through configured Solana RPC; `PortfolioPriceMark.observed_at` |
| Delete portfolio | Deleted mode and retained audit record | Authenticated subject, `mode`, deleted portfolio rows, and minimal audit event |

**Key invariants**:

* Every ledger entry belongs to exactly one portfolio and one mode. Paper entries cannot be written to a Live portfolio, or vice versa.
* A paper fill and all its ledger entries commit or roll back together.
* Ledger entries cannot be edited to repair a balance. Corrections use explicit compensating entries.
* A source event with identical values is idempotent. A duplicate source key with changed values returns `LEDGER_SOURCE_CONFLICT` and does not partially write.
* FIFO allocations never consume more units than available. Missing or unknown units remain marked unknown.
* A network fee is recorded exactly once as a separate SOL movement and is not included in trade profit or loss.
* Each owner has at most one portfolio per mode. Each portfolio has at most one active live sync.
* A portfolio in `deleting` state cannot accept new ledger entries or jobs. Deletion and worker ledger commits serialize on the portfolio row.
* Price marks are global by normalized mint. A missing or unsupported mark never produces a zero price.
* No client request can select another owner by passing an owner identifier.

**Security model**:

The server derives ownership from the authenticated session subject and applies it to every query and mutation. The exact authentication provider and session implementation belong to the separate authentication decision. Until that is accepted and implemented, portfolio routes fail closed. Wallet addresses are public chain identifiers, but server logs and audit events omit full addresses and transaction details. Live tracking is read only and has no signer or transaction submission path.

**Configuration required**:

No new environment variables. Reuse server only `DATABASE_URL` and `SOLANA_RPC_HTTP_URL`. Do not expose either to the mobile bundle.

**Critical test scenarios**:

* Paper fill transaction creates the expected ledger movements and a retry leaves positions unchanged, verifies **AC-1**, **AC-2**, and **AC-3**.
* A duplicate source key with changed values fails explicitly and rolls back all new entries, verifies **AC-2**.
* FIFO partial sale, transfer out, transfer in, swap fee, network fee, and unknown basis produce the specified known and unknown totals, verifies **AC-3**.
* Live sync ingests finalized activity from an RPC fixture, reports incomplete history, records recoverable unknown movements, and never invokes signing, verifies **AC-4**.
* A supported reserve mark calculates a value, a mark older than 60 seconds is stale and queues one refresh, and an unsupported mint remains unpriced, verifies **AC-5** and **AC-7**.
* Cursor paging covers empty and non empty positions and history, filters activity by asset, and keeps Paper and Live results separate, verifies **AC-1** and **AC-6**.
* Concurrent sync requests share the active job, cooldown requests receive a rate limit error, and failed jobs stop after five attempts, verifies **AC-7**.
* Missing authentication and an authenticated request for another subject cannot read, change, or delete portfolio data, verifies **AC-8** and **AC-9**.
* Portfolio deletion removes personal data and jobs, leaves shared price marks intact, and keeps only the minimal audit event for its 90 day retention, verifies **AC-9**.

## Build plan

The project uses a Tracer Bullet approach. First prove the paper fill to ledger to API to mobile read path. Then add valuation and the live worker without changing the paper accounting source of truth.

1. Ship the mobile Portfolio shell with a Paper/Live toggle, empty paper positions and activity states, and a locked Live wallet state. It is UI only: no routes, no network requests, and no invented totals. This prepares the mode separation required by **AC-1** without exposing any API.
2. Add the initial migration for `Portfolio` and `PortfolioLedgerEntry`; implement the transactional paper fill writer, stable source key checks, and FIFO calculations with focused logic tests, satisfies **AC-1**, **AC-2**, and **AC-3**.
3. Add the paginated positions and history routes, then connect the Portfolio screen through TanStack Query and the existing fetch transport. Keep mode, cursor, and asset filter in query keys. Invalidate affected reads after mutations and do not optimistically change accounting totals, satisfies **AC-1** and **AC-6**.
4. Add exact reserve based price marks and deduplicated refresh jobs. Return cached stale marks with a stale label, and return unsupported marks as unpriced. Verify reserve math, the 60 second threshold, and job deduplication, satisfies **AC-5** and **AC-7**.
5. Add the durable live sync job path, wallet setting, finalized history backfill, and ledger normalization. Add tests for unknown basis, unrecognized movements, retry limits, one active sync, and request cooldown. The job reports incomplete status when the configured RPC cannot provide complete history, satisfies **AC-4** and **AC-7**.
6. Add minimal audit events, 90 day cleanup, and idempotent portfolio deletion. Gate every route on the accepted authentication subject and test cross owner access before exposing the routes, satisfies **AC-8** and **AC-9**.

## Consequences

**Positive**:
* Paper and Live share accounting rules while remaining separate by owner and mode.
* A ledger supports idempotent retries, history, and reconciliation without trusting stored balance summaries.
* Unknown basis and stale or unsupported marks remain visible instead of becoming fabricated values.

**Negative / tradeoffs**:
* FIFO and positions require indexed ledger reads and may need a measured read projection if volume grows.
* Live history depends on the configured RPC provider's retained finalized history and account support.
* The feature cannot be fully integrated until authentication and paper fill contracts are accepted.
* TanStack Query adds client dependency and cache lifecycle behavior that the app must maintain.

**Neutral**:
* The app does not sign or submit transactions, provide tax reports, or display a cash balance panel.
* Live sync and price refresh run as durable jobs in the existing server process.
* Portfolio deletion removes owner data, while shared price marks remain available to other portfolios.

## Follow-up

* [ ] Design and implement authentication and sessions before exposing portfolio routes.
* [ ] Design the Paper trading fill identifier and transaction contract before wiring its writer.
* [ ] Define PumpSwap reserve discovery and confirm the supported account data under the PumpSwap routing decision. Market discovery spec 0004 covers token creation only.
* [ ] The selected `tanstack-query-best-practices` skill could not be installed because the skills CLI Git clone was blocked by the current Git safety configuration. It remains optional; add its project skill pointer to root `AGENTS.md` only if you install it later.
* [ ] The `native-data-fetching` skill informed the client data choice but is not listed in root `AGENTS.md`. Add its project skill pointer there if future agents should load those networking conventions.
