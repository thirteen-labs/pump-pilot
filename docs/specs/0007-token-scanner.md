# 0007. Token scanner

**Date**: 2026-12-08
**Status**: In Progress

## Summary

Discover is a read only scanner over the token feed the app already serves. It supports search, discovery time filters, ordering, refresh, pagination, and clear failure states. Risk scores and paper trades wait for their own data and server behavior.

## Context

The market worker and paginated API already provide validated token identity and discovery timestamps. The mobile screen had search and pagination, but its filter and sort controls did not match their labels, refresh and retry were absent, and failures were not shown.

The API has no price, volume, holder, category, risk, or paper trading fields. This slice stays inside the existing data contract and uses the current Obsidian theme and shared UI components.

## Requirements

**User stories**:

- As a trader, I want to find recently discovered tokens by name, symbol, or mint so I can inspect the available feed.
- As a trader, I want to refresh and browse more results so I can keep up with records stored by the market worker.

**Acceptance criteria**:

- **AC-1**: Discover loads pages from `GET /api/tokens` and validates them through the shared market schema. Cards show only API supplied name, symbol, mint, discovery time, and slot values.
- **AC-2**: Search matches name, symbol, and mint case insensitively after a short debounce. A clear action resets the query.
- **AC-3**: Time filters show all loaded records, records discovered in the last hour, or records discovered in the last 24 hours. Newest and oldest ordering both work across loaded results with a stable mint tie break.
- **AC-4**: Pull to refresh and a visible refresh action request the first page. Cursor pagination requests later pages, prevents duplicate mints, and offers retry after a page failure.
- **AC-5**: Initial loading, empty feed, no matches, initial feed error, later page loading, pagination error, and refresh failure are distinguishable. A refresh failure retains the last loaded rows and identifies them as the last successful feed.
- **AC-6**: Search, time filter, sort, refresh, and retry controls have accessible names and selected or disabled state. Touch targets are at least 48 dp and list content remains readable at larger text sizes.
- **AC-7**: The page uses the existing Obsidian palette, typography, and shared surfaces. One FlashList owns vertical scrolling.
- **AC-8**: The UI does not show fabricated prices, activity metrics, categories, risk flags, or balances, and does not create or imply a paper order.

## Options considered

### Option 1: Build the read only scanner now

Complete the mobile feed using the current API fields and defer unsupported trading data.

**Pros**:
- Delivers a useful screen without changing the data model or server contract.
- Keeps values traceable to the existing API.

**Cons**:
- Risk flags and a paper buy action remain unavailable.

### Option 2: Add risk and paper trading work to this feature

Expand the server, database, and trading features before completing Discover.

**Pros**:
- Could connect scanner actions to broader product behavior in one release.

**Cons**:
- Depends on undecided risk and paper accounting behavior and would broaden this slice substantially.

### Option 3: Wait for all scanner data

Keep Discover in its current partial state until the trading data exists.

**Pros**:
- Avoids an interim read only surface.

**Cons**:
- Leaves the existing feed and search path incomplete.

## Decision

**Chosen option**: Option 1: Build the read only scanner now.

Use the current API and implement a complete read only feed. Reuse the existing app UI and theme tokens. Keep risk and trade behavior out until those features define their data sources and server contracts.

## Rationale

The project already has a real paginated feed, so search, discovery time filters, ordering, and refresh can be useful without adding infrastructure. Risk and paper buy would depend on data and decisions that do not exist yet. Reusing the current visual system keeps the new screen consistent with the rest of the app.

## Feature design

**Data model sketch**:

No new persisted model. The list uses `MarketToken` fields `name`, `symbol`, `mint`, `firstSeenAt`, and `firstSeenSlot`. The creator, metadata URI, and on chain creation time remain available in the contract but are not needed for this scanner view.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/tokens` | GET | `limit`, optional cursor | token page and next cursor | Existing public read | 400 invalid query or cursor, 503 market unavailable |

No API changes are part of this feature.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Render a token card | Name, symbol, mint, discovery time, slot | Validated `MarketToken` from `GET /api/tokens` |
| Search | Name, symbol, mint matches | Loaded `MarketToken` strings, case folded in the client |
| Filter by time | Last hour and last 24 hours | `firstSeenAt` compared with the device clock |
| Order results | Oldest or newest first | `firstSeenAt`, then mint as stable tie break |
| Show feed checked time | Relative elapsed time | Client clock at the last successful response |
| Show refresh failure | Last loaded list and error message | Existing list state and the failed API request |
| Paginate | Additional tokens and completion state | `nextCursor` from the validated API page |

**Key invariants**:

- Client filters and sorting operate on loaded pages; newest and oldest controls do not claim a server wide order after pages have been selectively loaded.
- A refresh failure never clears the last successful list.
- Pagination appends each mint at most once.
- The client never derives or fabricates a price, risk score, category, volume, holder count, or trading result.
- Discover remains read only.

**Security model**:

The API exposes public market token records and accepts no account or trading mutations. No credentials or secrets are added to the client.

**Critical test scenarios**:

- Load a valid page, search by name, symbol, and mint, then clear the query, verifying **AC-1** and **AC-2**.
- Apply each time filter and both sort orders, verifying **AC-3**.
- Refresh, load a following cursor page, include a duplicate mint, and retry a failed page, verifying **AC-4**.
- Exercise initial loading, empty results, invalid server responses, network failure, and refresh failure with previously loaded rows, verifying **AC-1** and **AC-5**.
- Operate controls with assistive technology and larger text, verifying **AC-6** and **AC-7**.
- Confirm no price, score, category, risk, balance, or order is displayed or created, verifying **AC-8**.

## Build plan

1. [x] Make the Discover hook handle refresh, cursor pages, duplicate records, sorting, time filtering, debounced search, and request errors, satisfying **AC-1** through **AC-5**.
2. [x] Build the complete mobile feed screen with token cards, filters, refresh, pagination, error and empty states, using the current visual system, satisfying **AC-1** through **AC-8**.
3. [x] Update the Discover scope notes to record the read only boundary and the remaining dependencies, satisfying **AC-8**.

## Consequences

**Positive**:
- The existing market feed is useful without invented values or new server infrastructure.
- Refresh and pagination failures remain visible and recoverable.

**Negative / tradeoffs**:
- Time filtering and ordering cover loaded results only.
- Risk signals and paper trading actions remain outside this slice.

**Neutral**:
- No migration, dependency, or endpoint change is required.

## Follow-up

- [ ] Add risk flags after token detail and scoring defines a trusted source.
- [ ] Add a paper buy action after paper trading and portfolio accounting are available.
- [ ] Add a server sourced freshness value if the UI needs to distinguish a delayed worker from an old client response.
