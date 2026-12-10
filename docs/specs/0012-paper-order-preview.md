# 0012. Paper order preview

**Date**: 2026-12-08
**Status**: In Progress

## Summary

The Paper Preview route becomes a two step paper order flow for buys and sells. The user enters a SOL buy amount or token sell amount, reviews a server generated quote, then separately confirms the paper order. The screen never switches to live mode and shows no financial values until validated market, account, and paper trading data are available.

## Context

The existing `/paper-preview` route is a static unavailable state that accepts an optional `mintAddress`. Discover has a real read only token feed, but no price, risk, or trade data. Authentication screens are planned, while the Paper Trading and Risk features still own undecided server behavior.

This page must help the trader understand the simulated order before confirming it without implying that a live transaction will occur. It can define presentation and user flow now, but must consume quote, validation, and order results from their owning server contracts rather than creating a second trading rule set.

## Requirements

**User stories**:
- As a trader, I want to preview a paper buy or sell before confirming so that I understand the estimated result, costs, and limits.
- As a signed out visitor, I want to reach the paper preview from a token and know what sign in is required before an account specific quote or order.

**Acceptance criteria**:
- **AC-1**: Paper Preview receives a token context from Discover or token detail and shows the validated token name and symbol. A missing, malformed, or unavailable token context shows a recoverable unavailable state and no raw mint address.
- **AC-2**: The screen is paper only, always shows a clear Paper mode label, and has no live mode switch, signer, wallet connection, or blockchain submission action.
- **AC-3**: A trader must deliberately select Buy or Sell; neither side is selected by default. Buy amount is entered in SOL; sell amount is entered in token units and cannot exceed the server validated available paper position.
- **AC-4**: Amount inputs start empty. Input validation uses the token decimals and SOL precision supplied by validated data, preserves exact decimal text, and never uses floating point values for order amounts.
- **AC-5**: A signed out user can see public token context and the sign in prompt. Requesting a quote or placing an order requires a valid session and restores the Paper Preview destination after sign in.
- **AC-6**: Quote generation is an explicit Preview order action. The review step shows estimated output, execution price, swap fee, network fee when applicable, server defined slippage bound, quote time, and quote expiry. Amounts are shown in SOL and token units only.
- **AC-7**: Confirmation is enabled only for a valid, unexpired quote and server validated account constraints. Editing the amount or side invalidates the quote. An expired or changed quote must be refreshed and reviewed again before confirmation.
- **AC-8**: Confirm submits only the quote being shown. It is disabled while submission is pending and protects retry from duplicate orders using the unique order intent key bound to that quote by Paper Trading. A retry uses the same key and resolves to the original order. The client never presents a fill before the server confirms it.
- **AC-9**: After submission, the page shows server order state (`pending`, `partially_filled`, `filled`, `rejected`, or `cancelled`), confirmed executed quantity and fee states when available, plus a View Paper Portfolio action. A lost response is shown as submission outcome unknown, not an order status; the user can resolve it from Paper Trading order status/history and cannot unknowingly resubmit.
- **AC-10**: Missing market data, stale or expired quotes, unavailable paper balance or position, amount limit errors, insufficient funds, insufficient position, network failure, and expired session each have explicit recoverable states. No missing value is shown as zero.
- **AC-11**: The page uses the existing Obsidian screen, surface, typography, button, and theme token components, with accessible labels, text scaling, and numeric input behavior. It adds no new design system or dependency.

## Options considered

### Option 1: Two step preview and confirm

The user enters a size, requests a quote, reviews its details, then confirms that exact quote.

**Pros**:
- The confirmed order matches a quote the user explicitly reviewed.
- Quote refresh and expiry can be handled without silently changing the order.

**Cons**:
- Requires one more deliberate action than a direct trade form.

### Option 2: Quote continuously while typing

The screen refreshes the quote as the user changes amount or side and offers a confirmation action.

**Pros**:
- Shows estimates with less interaction.

**Cons**:
- Creates repeated requests and makes quote changes easier to miss.

### Option 3: Keep the current unavailable shell

Retain the route until paper trading and portfolio services are complete.

**Pros**:
- No order workflow is designed before its server contracts.

**Cons**:
- Leaves no user flow ready to connect when those contracts ship.

## Decision

**Chosen option**: Option 1: Two step preview and confirm

Build a paper only buy and sell page with explicit quote review and confirmation. This spec owns screen behavior and presentation; Paper Trading owns quote generation, order validation, idempotency, and order API behavior. Risk settings own applicable limits.

**Implementation skills**: `expo-overview` (`expo/skills`, `.agents/skills/expo-overview/`), `expo-data-fetching` (`expo/skills`, `.agents/skills/expo-data-fetching/`)

## Rationale

An explicit review step keeps the quote visible and lets the server expire it without silently changing what the user confirms. The app already separates paper and live portfolios, and the current route is explicitly a paper preview. Keeping service rules in Paper Trading and Risk prevents this screen from becoming a second source of trading policy.

## Feature design

**Data model sketch**:

No page specific persistent entities. The form and quote are temporary in memory. Paper order and fill records are owned by Paper Trading. Available balance and position are read from the authenticated Paper portfolio using the server derived subject.

**State transitions**:

`token_context_unavailable → form_ready → quote_loading → quote_review → submitting → order_result`

Recoverable transitions: `quote_loading → quote_unavailable`; `quote_review → quote_expired → quote_loading`; `submitting → submission_unknown → order_result` after an order status check; any authenticated state may move to `session_expired` and return after sign in. Editing the side or amount from `quote_review` returns to `form_ready` and discards the quote.

**API surface**:

This screen does not define or add endpoints. It consumes these operations from their owning contracts before enabling actions:

| UI operation | Owner and required validated values | Auth | Failure behavior |
|---|---|---|---|
| Load token context | Market token read contract: name, symbol, mint identity, decimals, and data freshness | Public | Show unavailable state; do not show raw mint or fabricate data |
| Load paper capacity | Portfolio contract: paper SOL balance and available token quantity for the selected mint, each with known/unavailable status and source time | Authenticated subject | Show stale capacity after 30 seconds in memory; server quote and confirmation checks remain authoritative |
| Request quote | Paper Trading quote contract: side, exact amount, token identity; returns quote ID, expected output, execution price, fee states and units, slippage bound, creation time, expiry, validation result | Authenticated subject | Map typed errors to inline state; do not produce a client estimate |
| Confirm order | Paper Trading order contract: quote ID and its unique order intent key; returns stable order ID, server status, confirmed fills and fee states when available | Authenticated subject | Same key returns the original order. Query by key or recent order list after an uncertain outcome; do not issue a fresh order automatically |
| Refresh order status | Paper Trading order status/history contract, queried by order ID or recent authenticated orders | Authenticated subject | Refresh on focus, pull to refresh, and every 30 seconds while foregrounded; stop when server state is terminal |
| Open portfolio | Existing Expo Router route `/(tabs)/portfolio?mode=paper` | Authenticated subject for private values | Select Paper explicitly, regardless of the last selected portfolio mode |

The Paper Trading feature may choose concrete endpoint paths and wire formats. It must provide the quoted values and safe error categories before this page enables order actions. Each quote includes a unique order intent key, usable only for confirming that quote; confirming it repeatedly returns the original order. Its order states are `pending`, `partially_filled`, `filled`, `rejected`, and `cancelled`; pending and partially filled are nonterminal, the other states are terminal. It must provide a status or recent order read that can resolve a lost confirmation response and a restart. Market and Portfolio values must be validated against their owning schemas on the client.

Every quote fee has an explicit state (`known`, `not_applicable`, or `unknown`), an amount only when known, and a unit. The screen shows `Not applicable` or `Unavailable` rather than rendering absent or unknown fees as zero. Portfolio capacity is a point in time hint. The Paper Trading server must atomically recheck current balance and sellable quantity at quote and confirmation, including concurrent orders; a stale client value cannot authorize an order.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Show token | Name, symbol, decimals, freshness | Validated token context from the Market contract using the route `mintAddress` as lookup input; never display the raw mint as fallback |
| Enter buy size | Exact SOL text and parsed lamports | User input and SOL precision of nine decimal places; final validation by Paper Trading |
| Enter sell size | Exact token amount text and atomic quantity | User input and token decimals from validated market metadata; available cap from the authenticated Paper portfolio |
| Show paper capacity | SOL balance and token quantity | Authenticated Portfolio contract; unknown or unavailable values remain labeled unavailable |
| Show paper capacity freshness | Capacity source time and stale label | Portfolio response `asOf`; client marks cached capacity stale after 30 seconds |
| Show quote review | Expected output, execution price, swap fee, network fee, slippage bound, quoted time, expiry | Validated Paper Trading quote response; each fee includes state and unit; no client side price or fee calculation |
| Enable confirmation | Current quote identity and validity | Quote response ID and expiry plus server supplied validation result; amount and side must still match the request |
| Show order result | Order status, executed amounts, fees, order reference | Validated Paper Trading order status response; no optimistic success. Fee state and unit are explicit |
| Return to caller after sign in | Saved Paper Preview route and token context | Authentication spec's allowlisted in memory destination restoration |

**Key invariants**:
- This page only places paper orders. No mode switch, wallet access, signing, or on chain transaction is available.
- A quote belongs to one token, side, and exact amount. Editing any of these discards it.
- The quote shown must be the quote submitted. Expired quotes cannot be confirmed.
- Server validation is authoritative for balance, sellable quantity, size limits, fees, slippage, and order acceptance.
- Missing, stale, or unknown values never become zero or a fabricated estimate.
- A pending or partially filled order is nonterminal and refreshes on focus, pull to refresh, and every 30 seconds in foreground. Filled, rejected, and cancelled are terminal. A timed out submit is a client `submission outcome unknown` state and is not described as a server order state or as filled.
- Each quote has one unique order intent key, and the server returns the same order for retries of that quote. After restart, do not resubmit automatically; resolve through authenticated Paper Trading order history.
- Capacity shown in the form is informational. Paper Trading atomically rechecks current funds and sellable quantity when quoting and confirming to protect against stale state and concurrent orders.
- The page stores no quote, order, balance, or position across app restarts.

**Security model**:

Token context is public. Quote, capacity, and order operations require a valid authenticated session and use its server derived subject. No account ID is accepted from the client. The screen does not hold credentials itself and uses the established auth session provider. Logout, session expiry, or account change clears private quote and capacity state. There is no live execution path from this screen.

**Configuration required**:
- No new client secrets or third party credentials.

**Critical test scenarios**:
- Happy path: open a validated token, enter a buy or sell size, request a fresh quote, review all values, confirm, receive server order status, and open Portfolio, verifying **AC-1** through **AC-9**.
- Failure case: quote expires or amount changes during review; confirmation becomes unavailable and the user must request and review a replacement quote, verifying **AC-6**, **AC-7**, **AC-10**.
- Auth and privacy: signed out user sees token context and sign in; expired session clears private values and restores the destination after sign in, verifying **AC-5**, **AC-10**.
- Duplicate prevention: double tap and timeout during confirmation do not create a second order or show a false fill, verifying **AC-8**, **AC-9**, **AC-10**.

## Build plan

1. Extend the existing Paper Preview route to load and validate token context, use the shared Obsidian UI, and show public unavailable and sign in states with no preselected side, satisfying **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-11**.
2. Add the buy and sell form with exact SOL and token quantity input, account capacity, accessible numeric entry, and explicit Preview order action, satisfying **AC-3**, **AC-4**, **AC-10**, **AC-11**.
3. Connect the paper quote response to the review state, show fees, slippage and expiry, invalidate changed or expired quotes, and block unavailable or invalid confirmation, satisfying **AC-6**, **AC-7**, **AC-10**.
4. Connect confirmation and authoritative order status, protect duplicate submission, handle ambiguous results and status refresh, and link to Paper Portfolio explicitly in paper mode, satisfying **AC-8**, **AC-9**, **AC-10**.

## Consequences

**Positive**:
- Traders can inspect the exact paper quote before confirming a simulated order.
- Quote expiry, server validation, and order results remain visible and honest.

**Negative / tradeoffs**:
- The action flow cannot be fully enabled until market token data, authentication, Paper Trading, Portfolio, and Risk contracts are available.
- A two step flow takes an extra tap and requires more loading and expiry states.

**Neutral**:
- The screen adds no persistence, server endpoint, or dependency.
- All financial values are presented in SOL and token units until a trusted fiat price source is designed.

## Follow-up

- [ ] Define quote fields, expiry rules, server validation, order idempotency, terminal order states, and order history/status lookup in Paper Trading (#14).
- [ ] Define paper buy and sell size limits and slippage policy in Risk (#16).
- [ ] Provide authenticated paper balance and position values from Portfolio (#15).
- [ ] Keep the preview and order actions unavailable until all required contracts exist.

## References

**Project sources** (verifiable, in this repo):
- `AGENTS.md` (Expo Router, SDK version, and mobile implementation rules)
- `docs/specs/0002-mobile-ui-foundation.md` (route shell, existing theme, and reusable Obsidian components)
- `docs/specs/0006-portfolio-accounting.md` (paper and live separation, exact amounts, fills, and marks)
- `docs/specs/0007-token-scanner.md` (validated token fields and read only Discover boundary)
- `docs/specs/0010-authentication-screens/index.md` (protected action sign in and destination restoration)
- `docs/scope/trading.md` (Paper Trading, Portfolio, and Risk ownership)
