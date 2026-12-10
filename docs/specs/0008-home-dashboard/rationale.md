# 0008. Home dashboard rationale

## Context

Home currently shows the product name, a generic market status card, and a link to Discover. The app has no dashboard API, authentication session, account summary, bot state, positions, or execution activity. The existing portfolio design is Proposed, and authentication has no accepted design. Presenting sample balances or pretending these systems are connected would mislead traders.

> Premise note: The Home page depends on authentication and several trading data sources that do not exist yet. Build the page against an explicit unavailable contract, then connect each source only after its own contract and server implementation are ready. The dashboard must not become a parallel source of accounting truth.

## Options considered

### Option 1: Keep the current Home landing screen

Retain the product introduction and Discover shortcut until account features are available.

**Pros**:
- No API or source dependencies are introduced.
- The screen remains very small.

**Cons**:
- It does not provide the requested trading overview.
- It leaves Home without a clear design contract for the later dashboard.

### Option 2: Build a validated dashboard with explicit unavailable sections

Create the dashboard layout and one aggregate API contract, with each section reporting its own availability and source time. Connect real data as its source features become available.

**Pros**:
- Gives Home a complete structure without inventing account values.
- Keeps section freshness and failure visible while sources are added incrementally.
- Uses one client request and one server projection instead of mobile request fan out.

**Cons**:
- Full dashboard data depends on authentication and multiple backend features that are not yet built.
- The aggregate response needs a stable section contract across those features.

### Option 3: Fetch each source directly from Home

Have the mobile screen call portfolio, bot, position, signal, and execution APIs independently.

**Pros**:
- Each feature can be connected independently.
- No aggregate server endpoint is needed.

**Cons**:
- Adds request fan out and client side coordination.
- Makes shared freshness, partial failures, and data ownership harder to present consistently.

## Rationale

The overview must never imply financial facts that the server cannot support. A single server projection gives every displayed value a named source while keeping accounting logic in the portfolio domain. Per section status and timestamps make partial failure honest without hiding healthy sections.

The existing mobile stack already uses Expo Router, shared Obsidian components, theme tokens, and a server API. The project tracer bullet approach favors adding this screen as a thin end to end read path after authentication and source contracts are defined, rather than building an independent dashboard data store.
