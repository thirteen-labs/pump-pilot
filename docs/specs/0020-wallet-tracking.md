# 0020. Wallet tracking

**Date**: 2026-12-11
**Status**: In Progress

## Summary

You watch wallets you choose, by pasting a public address. The server saves each watched wallet trade history (the rows an address traded) through durable jobs (background work units that survive restarts), then works out plain behaviour metrics (realised profit, win rate, hold time) from those saved trades. A wallet earns an eligible badge only after enough real history, so one lucky week can never pass as skill.

## Context

Spec 0006 already tracks your own wallet: one Live portfolio per signed in user, finalized activity sync (confirming chain activity is final before use), and profit maths that keeps unknown basis unknown. Wallet tracking is a different job. You pick other wallets to learn from, and later copy trading (following a wallet trades automatically) will need proof that a wallet history is real, long enough, and measured honestly.

Three forces shape this decision. First, numbers must be reproducible. A metric nobody can recompute from saved trades is an opinion, and copy trading on opinions loses money. Unrealised profit (paper gains on holdings still open) and recent streaks (short winning runs) are banned as ranking signals by the scope, because both flatter wallets that simply rode a rising token or got lucky last week.

Second, RPC cost is real. The project runs on a free Solana RPC tier, and every watched wallet sync spends that budget on signature paging (asking the RPC for older trades page by page) and transaction reads. Your own wallet sync already hit HTTP 429 responses in testing. Unbounded watch lists or sync on every screen open would burn the budget for every user.

Third, history from an RPC can be incomplete. Paging stops at what the provider still serves, some movements have no identifiable SOL value (token for token swaps, plain transfers), and a young wallet simply has little past. The design must show those gaps plainly instead of filling them with invented zeros.

Not deciding leaves copy trading (scope 18) with no trusted input, and leaves the Live wallet machinery serving only your own address.

## Requirements

**User stories**:
* As a trader, I want to watch a wallet by pasting its public address so that I can study wallets I trust or suspect.
* As a trader, I want behaviour metrics I can recompute from saved trades so that I never copy a wallet on a flattering snapshot alone.
* As a trader, I want an honest eligible badge gated on real history so that young or incomplete wallets stay out of copy trading.

**Acceptance criteria**:
* **AC-1**: A signed in user adds a watched wallet by pasting a public address. Invalid addresses are rejected. Adding enqueues the first sync, returns 201 for a new entry and 200 with the existing entry for a duplicate, and never changes a duplicate label. Labels are trimmed and capped at 64 characters. A user watches at most 25 wallets, enforced under an owner row lock so concurrent adds cannot race past the cap.
* **AC-2**: Each watched wallet syncs through durable jobs in PostgreSQL: one active job per entry, a new sync accepted at most once per minute per entry, retries with backoff up to five attempts, finalized activity only, and a resync never rewrites or duplicates saved trades. An unparseable transaction is skipped with the cursor advanced past it and the run marked history incomplete, so one poison signature cannot block a wallet forever. A run that reaches its signature cap with paging left chains a continuation job, so deep histories can still finish.
* **AC-3**: Saved trades are immutable. One signature plus entry index belongs to one watched wallet entry, exactly once, with a stored fingerprint over the Live field list detecting conflicting reuse as an explicit integrity error. Entry indexes are assigned by the decoder deterministic rule (ordered by mint and movement direction), copied from spec 0006.
* **AC-4**: Metrics are reproducible from saved trades. Derivation produces portion events (one sale portion matched to one bought lot, carrying realised lamports, acquisition time, and known or unknown basis). Realised profit sums known basis portions only (basis means what the wallet paid, in SOL), is stored nullable, and is null when no portion has known basis, so unknown is never shown as zero. Swap fees, when the decoder identifies them, add to buy basis and deduct from sell proceeds, and stay null when unidentifiable. Plain transfers and token for token swaps never count as closed trades or realised profit, and they remain visible in the trade list with unknown basis.
* **AC-5**: Version one shows this metric set per wallet: closed trade count (known basis sell portions), total trade count (buy, sell, transfer, and unknown token entries, excluding SOL and fee legs), realised profit in lamports (one SOL equals 1,000,000,000 lamports) or null, win rate over closed portions, average hold time over closed portions measured from lot acquisition to sale (null when none qualify), basis status aggregated over closed portions (known when every portion is known, partial when some are, unknown when none are or none exist), first and last trade times from buy and sell entries only, last active time from any entry, and the eligible flag. An initial snapshot with zero counts, null realised profit, unknown basis, and eligible false exists from the moment a wallet is added.
* **AC-6**: The eligible flag is true only when all hold together: at least 20 closed trades, a first to last trade span of at least 30 days from buy and sell entries, the latest sync state is ready, history is not marked incomplete, and basis status is known. List ordering is eligible first by realised profit per closed trade descending, then ineligible by last active time descending, nulls last, with the entry id ascending as the final tie break. Unrealised profit and recent streaks never influence ordering or eligibility.
* **AC-7**: Every read and write is scoped to the authenticated owner. The client cannot supply an owner identifier. Signed out requests receive 401.
* **AC-8**: Trades commit per transaction during a sync and the resume cursor advances with them, but the snapshot rebuilds only once, in the job completion transaction. When RPC fails or rate limits a sync, the job retries with backoff and the entry keeps its last completed snapshot with its computed time and a visible incomplete or failed sync state. No metric is fabricated, cleared to zero, or refreshed from a partial backfill.
* **AC-9**: Removing a watch entry locks the entry row, then deletes its trades, snapshot, and jobs by cascade, and returns HTTP 204 always, including for repeats and for ids the caller does not own, so existence never leaks. Audit events (`tracked_wallet.added`, `tracked_wallet.sync_requested`, `tracked_wallet.deleted`) record event names only, never wallet addresses, under the same 90 day retention as portfolio audit events.
* **AC-10**: The app stores public addresses only. It never stores keys, never signs, and never submits a transaction for a watched wallet.

## Options considered

### Option 1: Dedicated trades table plus snapshot, durable jobs (chosen)

Watched wallets get their own tables next to your ledger pattern: saved trades shaped like ledger entries, plus one metrics snapshot row per entry rebuilt once in the job completion transaction. Sync runs as durable jobs reusing the claim, lease, and backoff behaviour of your own wallet sync. Metrics derivation extends the Live FIFO derivation (first in, first out lot matching) with portion events as a pure function over saved trades.

**Pros**:
* Every metric traces to immutable saved trades, and rebuilding only at job completion means a failed or partial sync never publishes half backfilled numbers.
* Snapshot reads stay cheap while screens poll, where deriving FIFO lots over full history on every read already drew review findings on the Live path.
* Your own portfolio rows stay clean, so watched wallet data can never leak into your holdings views.

**Cons**:
* A stored snapshot lags trades committed by a failed run until a later run completes. The computed time and sync state make that lag visible, and one writer module must own rebuilds.
* Two users watching one address pay twice in RPC reads, since each user keeps their own copy.
* New tables and job subject column add a second sync consumer to operate.

### Option 2: Reuse portfolio rows per watched wallet

Each watched wallet becomes a portfolio row, reusing the Live service, derivation, and job code almost unchanged.

**Pros**:
* Least new code. One derivation path serves own and watched wallets.
* Delete and sync behaviour already exist to copy.

**Cons**:
* Portfolio lists, mode separation, and privacy rules built for exactly one own wallet per user start bending. A mode mixup could show someone else wallet holdings as your own.
* Per candidate metrics and eligibility still need new storage, so the reuse saves less than it promises.

### Option 3: Shared global history per address, metrics derived on read

One trade history per address serves every user, and metrics compute at read time with no snapshot table.

**Pros**:
* RPC reads happen once per address worldwide, and derived values can never go stale.
* No snapshot drift risk at all.

**Cons**:
* Sharing brings deletion, privacy, and poisoning questions (one bad sync serves everyone) into version one.
* Full history FIFO derivation on every read repeats the unbounded read already flagged on the Live positions path, and the 3 second polling habit would amplify it.

## Decision

**Chosen option**: Option 1: Dedicated trades table plus snapshot, durable jobs

Watched wallets live in dedicated tables owned per user, sync through durable jobs, and publish metrics from a snapshot rebuilt once at job completion, with eligibility gated on 20 closed trades over at least 30 days plus a ready sync, complete history, and known basis.

## Rationale

Reproducibility is the product promise here, so trades land as immutable rows first and every number derives from them. The snapshot is the one deliberate exception to deriving on read: covered ground from the Live review showed full history derivation on each poll does not scale, and watched wallet screens will poll while syncs run. Rebuilding only at job completion (cross check finding, accepted over the first draft same transaction rule) keeps half backfilled numbers off screens and avoids rebuilding FIFO lots per signature. The runner up, derive on read, stays attractive if polling never materialises, and the pure derivation module keeps that door open without a schema change.

Dedicated tables beat portfolio reuse because ownership differs in kind: your Live portfolio is your own money view with one row per user, while a watch list is many candidate wallets per user with metrics, labels, and a cap. Sharing one global history was rejected for version one because its deletion and poisoning rules deserve their own decision, and duplicated RPC cost is acceptable at a 25 wallet cap on the free tier.

## Feature design

**Data model sketch**:

* `tracked_wallets`: `id` uuid primary key, `owner_user_id` uuid not null referencing `users` with cascade delete, `wallet_address` text not null (validated public key, canonical base58), `label` text nullable (user set nickname, trimmed, at most 64 characters), `sync_state` text not null (values below), `last_sync_requested_at` timestamptz nullable (the cooldown source), `last_resume_cursor` text nullable (deepest processed signature for incomplete backfills), `last_synced_at` timestamptz nullable, `last_head_signature` text nullable, `created_at` and `updated_at` timestamptz not null. Unique constraint on (`owner_user_id`, `wallet_address`). Index on `owner_user_id`.
* `tracked_wallet_trades`: `id` uuid primary key, `tracked_wallet_id` uuid not null referencing `tracked_wallets` with cascade delete, `signature` text not null, `entry_index` integer not null, `source_fingerprint` text not null (hash over the Live fingerprint field list, copied from the wallet worker), `normalized_mint` text not null, `source_mint` text nullable, `token_decimals` integer not null, `quantity_delta_atomic` text not null (signed integer as decimal string), `value_sol_lamports` text nullable, `swap_fee_lamports` text nullable, `basis_status` text not null (per entry outcome written by derivation at job completion), `activity_type` text not null, `occurred_at` timestamptz not null, `created_at` timestamptz not null. Unique constraint on (`tracked_wallet_id`, `signature`, `entry_index`). Index on (`tracked_wallet_id`, `occurred_at` descending).
* `tracked_wallet_metrics`: `tracked_wallet_id` uuid primary key referencing `tracked_wallets` with cascade delete, `closed_trade_count` integer not null, `total_trade_count` integer not null, `win_count` and `loss_count` integer not null, `realized_known_lamports` text nullable (signed decimal string, null when no portion has known basis), `basis_status` text not null (`known`, `partial`, or `unknown`), `average_hold_seconds` integer nullable, `first_trade_at` and `last_trade_at` timestamptz nullable, `last_active_at` timestamptz nullable, `eligible` boolean not null, `history_incomplete` boolean not null, `computed_at` timestamptz not null. One row is created at add time with zero counts, null realised profit, unknown basis, and eligible false.
* `portfolio_jobs` gains a nullable `tracked_wallet_id` reference with cascade delete from `tracked_wallets`. Exactly one of `portfolio_id` and `tracked_wallet_id` is set per row, enforced by a check constraint. One claim loop dispatches by subject (own portfolio or watched wallet), claims oldest first, and the job payload is a discriminated union on subject kind. Watched wallet dedupe keys are `tracked:{id}:sync`, and the partial unique index predicate is written verbatim in the migration, matching the lesson from the own wallet insert bug.
* One migration adds all of this. No new environment variables.

**State transitions**:

Watch entry sync state: adding a wallet enqueues the first sync at once, so entries rest in `queued`, then `running`, then `ready` (sync completed and history exhausted) or `incomplete` (sync completed with gaps, such as partial RPC history or a skipped poison signature), or `failed` (job exhausted retries with the last snapshot kept). A new sync request moves `ready`, `incomplete`, or `failed` back to `queued` under the one minute cooldown. Eligibility is not a state: it is a derived flag recomputed with every snapshot.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/tracked-wallets` | POST | `walletAddress`: string (req), `label`: string (opt) | 201 new entry with first sync queued, or 200 existing entry on duplicate | bearer | 401, 400 validation, 422 cap reached, 429 rate limited |
| `/api/tracked-wallets` | GET | `limit` (opt, default 25, max 100), `cursor` (opt) | entries with snapshot metrics and eligible flag, ordered per AC-6 | bearer | 401, 400 invalid limit or cursor |
| `/api/tracked-wallets/{id}` | GET | path id | entry plus full snapshot metrics and computed time | bearer owner only | 401, 404 not yours |
| `/api/tracked-wallets/{id}/trades` | GET | path id, `limit`, `cursor`, `assetMint` (opt, normalised so the SOL mint groups wrapped SOL like Live history) | paged saved trades with stored per entry basis status, token symbol and name joined from market tokens with the short mint label fallback | bearer owner only | 401, 404 not yours |
| `/api/tracked-wallets/{id}/sync` | POST | path id | precedence mirrors Live: an active job is joined and returned first (200), then the one minute cooldown refuses with 429 and retry time, otherwise a fresh job enqueues (202) | bearer owner only | 401, 404, 429 cooldown |
| `/api/tracked-wallets/{id}` | DELETE | path id | empty body, 204 always | bearer | 401 |

List ordering (AC-6) is computed in the service from snapshot columns with the full sort key named there, and the cursor encodes the whole sort tuple plus entry id, so eligibility flips between pages cannot duplicate or skip rows silently beyond the documented tuple rule. Unrealised profit is never computed for watched wallets in version one, so it cannot leak into ordering.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Add wallet | entry identity and sync state | validated input address, service created row |
| Add wallet | cap refusal at 25 | count of `tracked_wallets` rows for the owner |
| Sync | saved trades | finalized RPC reads via the existing wallet transaction client, decoded by the Live decoder rules |
| Sync | snapshot metrics | pure derivation over all saved trades for the entry, run once in the job completion transaction |
| Read wallet | realised profit | `tracked_wallet_metrics.realized_known_lamports` |
| Read wallet | win rate | `win_count` and `loss_count` snapshot columns |
| Read wallet | average hold time | `average_hold_seconds` snapshot column, null when no qualifying closed trade |
| Read wallet | eligible flag | snapshot column, computed from the 20 trade and 30 day gate, sync state, history completeness, and basis status (constants in the derivation module, decided here) |
| Read wallet | history span | `first_trade_at` and `last_trade_at` snapshot columns |
| Read trades | per row basis status | `tracked_wallet_trades.basis_status` column, written by derivation at job completion |
| List ordering | realised profit per closed trade | `realized_known_lamports` divided by `closed_trade_count` in the service, eligible entries only |

**Key invariants**:

* One entry per (owner, address). At most 25 entries per owner.
* Snapshot freshness: a snapshot is only ever written by the job completion rebuild over all committed trades, and its computed time always names the run that produced it. Trades from a failed run may be ahead of the snapshot, never the reverse.
* Trade identity (`tracked_wallet_id`, `signature`, `entry_index`) is unique, and conflicting reuse is an integrity error, never an overwrite.
* Unknown basis is never zero filled, in metrics or in list ordering.
* Eligibility requires the full gate in AC-6. No other signal, including streaks or open position gains, can set it.
* Exactly one job subject per job row: own portfolio or watched wallet.

**Security model**:

Owner scoped throughout, following the Live pattern: the client never supplies an owner identifier, reads and writes filter by the session user, and another user entry reads as not found. Public addresses only, stored after the existing public key validation. No keys, no signing, no submission. Audit events record action names only, never addresses, matching spec 0006. Rate limiting reuses the live route limiter (burst 10, refill 30 per minute per caller) plus the per entry one minute sync cooldown. No compliance scope applies: watched addresses are public chain data, and no personal data beyond the owner account is involved.

**Critical test scenarios**:
* Happy path: add a wallet, sync completes, snapshot metrics and paged trades read back, and recomputing metrics from saved trades in a test matches the snapshot, verifies **AC-2**, **AC-4**, **AC-5**
* Gate boundary: 19 closed trades or a 29 day span stays ineligible, 20 trades over 30 days with ready sync and known basis becomes eligible, verifies **AC-6**
* Unknown basis: transfers and token for token swaps appear in trades, count in no closed trade, and move no realised profit, verifies **AC-4**
* Failure case: RPC 429 mid sync retries, keeps the prior snapshot and computed time, and shows incomplete state, verifies **AC-8**
* Poison signature: one unparseable transaction is skipped, history is marked incomplete, paging continues, and eligibility stays false, verifies **AC-2**, **AC-6**
* Auth: another user reading or syncing the entry receives not found, signed out receives 401, verifies **AC-7**
* Cap and duplicate: the 26th distinct wallet is refused, re-adding a watched address returns the existing entry, verifies **AC-1**
* Delete: removal clears trades, snapshot, and jobs, and a repeat delete still returns 204, verifies **AC-9**

## Build plan

Tracer bullet order: prove one watched wallet end to end (add, sync, metrics, screen) before widening to list polish.

1. Migration for the three tracked tables plus the job subject column, and shared contracts for entry, metrics, and trade pages., satisfies **AC-1**, **AC-3**, **AC-9**
2. Pure metrics derivation over saved trades (portion events from FIFO matching extending the Live derivation, swap fee treatment per AC-4, gate constants 20 and 30 days, win rate, average hold, per entry basis outcomes) with unit tests at the gate boundary and counting unit edges., satisfies **AC-4**, **AC-5**, **AC-6**
3. Tracked wallet service: add with validation, cap, and duplicate handling, owner scoped reads, paged trades, delete, and audit events without addresses., satisfies **AC-1**, **AC-7**, **AC-9**, **AC-10**
4. Sync worker subject for watched wallets: subject dispatch in the one claim loop, durable jobs, cooldown from the requested time column, backoff, finalized reads, per transaction trade commits with resume cursor, poison signature skip with gap marking, continuation chaining at the run cap, fingerprint conflict detection, and the completion transaction snapshot rebuild., satisfies **AC-2**, **AC-3**, **AC-8**
5. API routes for the surface above behind the shared limiter, with contract tests for errors and ordering., satisfies **AC-1**, **AC-6**, **AC-7**
6. Client watch list and wallet detail screens on the existing data layer: add by pasted address, metrics with computed time and basis status, eligible badge, trade drill down, sync and error states, and mutation invalidation., satisfies **AC-5**, **AC-6**, **AC-8**
7. End to end proof on the production build: add a real wallet, watch its sync settle, verify metrics against a recomputation from the saved trades, then clean up the throwaway account., satisfies **AC-2**, **AC-4**, **AC-5**

## Consequences

**Positive**:
* Copy trading (scope 18) gains a trusted, reproducible input with an explicit eligibility gate.
* Watched wallet evidence persists as immutable trades, so metrics can be audited long after RPC history ages out.
* Own wallet and paper views stay untouched by candidate wallet data.

**Negative / tradeoffs**:
* The snapshot can drift if a future writer bypasses the completion rebuild. One writer module plus tests must guard it. Global RPC spend across accounts is accepted exposure in version one: the 25 wallet cap bounds each account, and the shared history follow-up is the structural fix.
* Per user copies of the same address spend duplicate RPC budget. The 25 wallet cap bounds this per account, not across accounts.
* Eligibility depends on RPC served history. A wallet with deep history beyond provider paging reads as incomplete, which is honest but may frustrate users.

**Neutral**:
* `portfolio_jobs` gains a second subject kind. Job claim queries and dedupe keys must be rechecked wherever jobs are listed.
* Average hold time and win rate use known basis closed trades only, so wallets rich in transfers show thinner metrics than raw activity suggests. That is the intended honesty trade.

## Follow-up

* [ ] Copy trading design (scope 18) consumes the eligible flag. It must not invent a second, weaker gate.
* [ ] Consider a shared global history per address once per user copies measurably hurt the free RPC tier. That sharing needs its own deletion and poisoning rules.
* [ ] Consider entry points beyond pasted addresses (token screen watch button) after the first slice proves the sync path.
* [ ] Stateful service tests for enqueue, cooldown, and worker resume for watched wallets, following the open test debt from the 2026-12-11 review.
