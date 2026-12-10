# 0008. Home dashboard

**Date**: 2026-12-08
**Status**: In Progress

## Summary

Home becomes a trade cockpit that shows the account, automation, positions, and latest activity in one mobile screen. It uses one authenticated dashboard request and shows only validated server data, with clear loading, unavailable, and stale states. Until the required account and trading sources exist, those sections stay unavailable and the user can explore Discover.

## Requirements

**User stories**:
- As a trader, I want a compact overview of my account and automation so that I can understand the current trading state at a glance.
- As a trader, I want unavailable and stale values called out so that missing or old data cannot look like zero or current data.
- As a trader, I want to reach Discover from Home so that I can continue to the live feature while account features are being built.

**Acceptance criteria**:
- **AC-1**: Home presents, in order, an account snapshot, bot and emergency status, open positions, and recent activity, followed by the Explore Discover action. It reuses the shared Obsidian screen, text, surface, and theme token components, with small dashboard specific metric and preview rows.
- **AC-2**: The account snapshot shows the current paper or live mode and balance, exposure, realized P&L, unrealized P&L, and daily loss in SOL only when each value is validated by the server. Unsupported or missing values have an explicit unavailable state and are never rendered as zero. Home does not change trading mode.
- **AC-3**: The bot block shows bot state, emergency stop state, and a compact active strategy count when available. The emergency stop action opens a separate confirmation flow and never activates the stop directly from Home. A View all action routes to AI Bot.
- **AC-4**: Positions are ordered by largest SOL exposure first. Up to a compact first page is shown with token name or symbol, exposure, and unrealized P&L when valued. Missing valuation is labeled unavailable. An empty result says "No open positions". View all routes to Portfolio.
- **AC-5**: Recent signals and executions appear in one time ordered feed. Each row identifies event type, token or strategy, status, and event time. Fill size and P&L are not required in the preview. View all routes to AI Bot.
- **AC-6**: Initial loading uses section sized skeletons. A section failure leaves healthy sections visible and marks only the failed section unavailable, without substituting zero or fabricated data.
- **AC-7**: Home refreshes on screen focus, pull to refresh, and every 30 seconds while foregrounded; it pauses interval refresh in the background. A last validated snapshot is held in memory for the current app session only. If refresh fails, that snapshot remains visible with a prominent stale label and its source time. It is not persisted across app restarts.
- **AC-8**: Each independently sourced section carries and displays its own "as of" time. Partial failures or refreshes cannot make one section appear as fresh as another.
- **AC-9**: `GET /api/dashboard` requires an authenticated session and is scoped to that session’s subject. Signed out requests fail closed. The response is a read only computed projection and does not persist a second dashboard snapshot.

## Decision

**Chosen option**: Option 2: Build a validated dashboard with explicit unavailable sections.

Home uses one authenticated `GET /api/dashboard` read. The server computes a read only summary from its authoritative feature records. The mobile screen retains only the last validated response in memory and labels stale data clearly.

## Feature design

**Data model sketch**:

No dashboard table or migration is added. The response is computed from the authenticated subject’s authoritative records:

- Account values and open positions come from the paper or live portfolio accounting source defined by [0006](../0006-portfolio-accounting.md), once that Proposed spec and its prerequisite contracts are accepted and built.
- Bot state, emergency stop state, and active strategy count come from the bot and strategy domain records. Their source contracts are not yet specified.
- Activity comes from signal and execution records, with stable event time and status. Their source contracts are not yet specified.
- Token display name or symbol comes from validated local token metadata when present; otherwise the source token mint is shortened for display.
- The wire response uses a discriminated section shape: `{ status: "available", asOf: <UTC RFC3339 timestamp>, data: <payload> }` or `{ status: "unavailable", asOf: null, data: null }`. `stale` is a client cache state, not an API source status. The top level response has `generatedAt` for diagnostics, never as a substitute for section timestamps.
- SOL quantities and P&L are exact decimal strings supplied by the server. Missing or unsupported values are represented as unavailable, never numeric zero. The UI does no accounting calculations.
- All source times are UTC RFC3339 strings. For a nonempty result, `asOf` is the newest source update or valuation time represented in the section. For an available empty result, it is the server read time for that source.

**Response contract**:

```ts
type DashboardSection<T> =
  | { status: 'available'; asOf: string; data: T }
  | { status: 'unavailable'; asOf: null; data: null };

type PositionPreview = {
  normalizedMint: string;
  displayLabel: string;
  exposureSol: string | null;
  unrealizedPnlSol: string | null;
  valuationAsOf: string | null;
};

type ActivityPreview = {
  eventId: string;
  eventType: string;
  tokenOrStrategyLabel: string;
  status: string;
  occurredAt: string;
};

type DashboardResponse = {
  generatedAt: string;
  account: DashboardSection<{
    mode: 'paper' | 'live' | null;
    balanceSol: string | null;
    exposureSol: string | null;
    realizedPnlSol: string | null;
    unrealizedPnlSol: string | null;
    dailyLossSol: string | null;
  }>;
  bot: DashboardSection<{
    state: string | null;
    emergencyStopState: string | null;
    activeStrategyCount: number | null;
  }>;
  positions: DashboardSection<{ items: PositionPreview[] }>;
  activity: DashboardSection<{ items: ActivityPreview[] }>;
};
```

SOL decimal strings match `^-?[0-9]+(\.[0-9]{1,9})?$` and use no grouping separators or exponent notation. Nullable metrics mean that one metric is unavailable while its section is otherwise available. A whole unavailable section has `data: null`. Domain contracts own the allowed bot, emergency, event type, and event status strings. Activity `eventId` is a stable composite of source type and source ID, so IDs from different source tables cannot collide.

**Screen structure**:

1. Existing brand and Home heading, with a paper or live status chip when known.
2. Account snapshot: balance, exposure, realized P&L, unrealized P&L, daily loss.
3. Bot and emergency status: bot state, emergency stop state and confirmation entry point, active strategy count, View all to AI Bot.
4. Open positions: largest exposure first, compact preview, empty state, View all to Portfolio.
5. Recent activity: chronological signal and execution previews, View all to AI Bot.
6. Explore Discover action.

Use shared Obsidian surfaces and typography, theme spacing, and accessible touch targets. Keep card content compact for phone widths. Do not add chart libraries for this overview. Render no account values for signed out users; show a signed out state and clear the in memory snapshot. The auth feature owns the eventual sign in destination.

**State transitions**:

- Initial read: `loading` to `available` or `unavailable` independently for each section.
- Refresh success: replace only with a validated response and update each section’s own `asOf`.
- Refresh failure or an unavailable section in a partial response: retain the prior validated section payload, if any, and mark that cached section `stale` using its original `asOf`; without a prior value, mark it `unavailable`. A newly available section replaces its prior value.
- Auth subject or selected mode change: clear the prior snapshot before rendering values for the new context. Logout, session expiry, and app session end clear the snapshot.
- Concurrent focus, pull, and interval triggers for the same subject and mode are coalesced into one request. Ignore a response if it belongs to an earlier subject or mode. Requests time out after 15 seconds. A failed request is not retried automatically; the next focus, interval, or user refresh may try again.
- App background: pause the 30 second timer. App foreground or screen focus triggers a refresh.

**API surface**:

`asOf` is the latest source update time represented by that section, not the time the aggregate endpoint was called. Empty collections are valid available data. A source failure is represented per section; it does not fail unrelated sections. Authentication failure remains a whole request failure and uses the existing `{ error: { code, message } }` JSON envelope.

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/dashboard` | GET | None; subject and active mode derived from authenticated server session and its account selection | `DashboardResponse` as defined above. Positions contain at most 5 items; activity contains at most 10 items. No pagination on this overview. | Required authenticated session; subject scoped | `401 UNAUTHENTICATED` for missing or expired session; `503 DASHBOARD_UNAVAILABLE` only when the aggregate projection cannot be formed. Individual source errors return HTTP 200 with that section unavailable. |

The aggregate is not a cross domain transaction. Each section is a separately sourced view with its own `asOf`; the response may reflect different source moments. If a source contract cannot supply a trustworthy time, its section is unavailable rather than assigned `generatedAt`.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Read account section | mode | Server side active mode associated with the authenticated subject; no client mode query parameter |
| Read account section | balance, exposure, realized P&L, unrealized P&L, daily loss in SOL | Validated portfolio/accounting service output; exact decimal strings; unavailable until source exists. Metric definitions, daily loss boundary and timezone belong to the accepted portfolio and risk contracts |
| Read bot section | bot state, emergency stop state, active strategy count | Authenticated subject’s bot and strategy records; state strings and the definition of active come from their owning accepted contracts; unavailable until sources exist |
| Read positions section | token display, exposure, P&L, ordering | Portfolio positions and validated SOL valuation; exposure is validated position market value in SOL. Sort known exposure descending, unavailable exposure last, then normalized mint ascending. Missing valuation remains unavailable |
| Read activity section | type, token or strategy, status, event time, order | Signal and execution source records; at most 10 records merged by event time descending, then event type ascending, then stable source ID ascending |
| Render token label | name, symbol, or shortened mint | Validated server token metadata; if missing, invalid, or stale, use first four and last four mint characters separated by an ellipsis; shorter mints remain unchanged |
| Render freshness | section `asOf`, stale label, relative time | UTC RFC3339 source time returned for that section; client clock only formats relative display |
| Render empty positions | "No open positions" | Successful available positions result with an empty list |
| Open emergency stop flow | confirmation route | Future Expo Router route `/emergency-stop-confirmation`, owned by the emergency stop feature; Home only navigates and passes no implicit activation command |
| Open previews and Discover | View all or Explore Discover destination | Expo Router routes `/(tabs)/portfolio`, `/(tabs)/ai-bot`, and `/(tabs)/discover` |

**Key invariants**:

- Never infer a financial value from missing data, empty state, or a failed request.
- All values are for the authenticated subject and the active server selected mode.
- Paper and live data are never combined in the same value or position list.
- A section is available only when its own source read and validation succeeded.
- Stale in memory values are never relabeled as current and are cleared when the app session ends.
- Unavailable exposure ranks below all known position exposure. Equal values use normalized mint ascending. Activity uses a cross source stable order.
- A partial unavailable response does not erase a previous validated section during the current session; it marks that section stale. Without an earlier value, the section remains unavailable.
- Dashboard reads do not mutate portfolios, bot state, emergency state, or trading mode.

**Security model**:

The API requires the accepted app authentication session design and derives owner identity on the server. It does not accept an owner ID or mode from the client. The client cache is keyed by authenticated subject and active mode, and is cleared on logout, expiry, subject or mode change, or app session end. A `401` clears cached account data and shows the signed out state. Until authentication exists, the dashboard endpoint must not expose account data. This spec does not choose an authentication provider or session mechanism; that prerequisite needs its own accepted decision before the endpoint is enabled.

**Critical test scenarios**:

- Authenticated response combines valid source sections, orders positions and activity correctly, and keeps the selected mode separate, verifies **AC-2**, **AC-4**, **AC-5**, and **AC-9**.
- Missing metrics, unsupported valuations, and missing token metadata render unavailable values or shortened mints without zeros, verifies **AC-2** and **AC-4**.
- One source fails while the other sections remain visible and the failed section is unavailable, verifies **AC-6** and **AC-8**.
- Refresh failure retains the last validated current session values with stale labels; a new app session has no cached values, verifies **AC-7** and **AC-8**.
- Focus, pull to refresh, foreground interval, and background pause follow the refresh contract, verifies **AC-7**.
- Emergency stop entry opens confirmation and does not issue a stop command until confirmed in its own flow, verifies **AC-3**.
- Empty positions show the explicit empty state and View all and Explore Discover route to the intended tabs, verifies **AC-1**, **AC-3**, **AC-4**, and **AC-5**.
- Signed out reads receive an authentication error and no account data, verifies **AC-9**.
- Concurrent refresh triggers coalesce; delayed responses from a prior subject or mode are ignored, and logout clears cached values, verifies **AC-7**, **AC-8**, and **AC-9**.

## Build plan

Use the project’s Tracer Bullet approach. First establish the authenticated read contract and render one real source through the mobile screen, then connect the remaining source sections as their own domain contracts ship. Keep the unavailable UI usable throughout.

1. Build the Home section layout, skeletons, explicit unavailable and empty states, routes, and accessible compact previews using shared Obsidian components. Keep Discover reachable. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, and **AC-6**.
2. Define and implement the authenticated aggregate response as a projection, initially backed by the first completed account source. Add per section status and source timestamps, partial failure behavior, and exact SOL string values. Do not enable it before the auth decision and source API are implemented. Satisfies **AC-2**, **AC-6**, **AC-8**, and **AC-9**.
3. Connect bot, emergency stop, strategy, positions, signal, and execution sections as their source contracts become available. Keep emergency activation behind its own confirmation flow, sort and merge using the specified stable keys, and retain explicit unavailable states until each source is connected. Satisfies **AC-3**, **AC-4**, and **AC-5**.
4. Add in memory last validated response handling and refresh on focus, pull, and 30 second foreground intervals, pausing in background. Verify stale labels and session reset behavior. Satisfies **AC-7** and **AC-8**.

## Consequences

**Positive**:
- Home has a clear cockpit structure before all data sources are ready.
- Valid data can remain useful through a temporary refresh failure without being mistaken for current data.
- The server remains the only source of financial calculations.

**Negative / tradeoffs**:
- The complete dashboard cannot be delivered until authentication and the account, bot, strategy, stop, signal, and execution domains provide stable server data.
- Section status and timestamp semantics add response shape and client state handling.

**Neutral**:
- The dashboard adds no durable database data and no device storage of balances or activity.
- The current Home landing content is replaced by the dashboard shell while its unavailable sections explain which data is not connected.

## Follow-up

- [ ] Design and accept the authentication and session model before enabling the dashboard API.
- [ ] Define server contracts for bot state, strategies, emergency stop status, signals, and executions before connecting those sections.
- [ ] Reconcile account and position fields with the portfolio accounting spec before implementation; neither spec is accepted yet.
- [ ] Define daily loss calculation boundary and timezone with the owning accounting or risk spec.
- [ ] Define the emergency stop confirmation route and behavior in the emergency stop feature before implementing its Home action.

## Rationale

See [rationale.md](rationale.md).
