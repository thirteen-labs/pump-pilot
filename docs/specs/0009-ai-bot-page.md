# 0009. AI Bot page

**Date**: 2026-12-08
**Status**: In Progress

## Summary

The AI Bot tab becomes a strategy cockpit. It shows validated bot and emergency status, lets you find and manage strategies across the five planned types, and provides a chronological signals and executions feed. Until authentication and the trading APIs exist, the screen shows clear unavailable states and offers no pretend controls.

## Context

The AI Bot tab currently displays static “Paused” and “Paper mode” labels and says controls are not available. There is no authentication session, strategy API, bot state service, or activity feed in the app. The static state can be mistaken for a real server state once users rely on this page.

> Premise note: The AI Bot page depends on authentication, strategy configuration, strategy lifecycle, risk, and emergency stop decisions that are not accepted yet. This spec defines the page and its client contract only. Each owning feature must define and build its server rules before the related controls are enabled. The page must not invent strategy records or bot state.

## Requirements

**User stories**:
- As a trader, I want to see the current bot and emergency state so I can tell whether automation is operating or blocked.
- As a trader, I want to find and manage my strategies across the planned strategy types so I can control the automation I configured.
- As a trader, I want to review recent signals and executions in time order so I can understand what the bot has done.

**Acceptance criteria**:
- **AC-1**: The AI Bot tab shows the active paper or live mode as a status only. It does not switch modes or display a fixed mode as if it came from the server.
- **AC-2**: The page shows validated bot state, active strategy count, and emergency stop state near the top. Missing or failed sources are labeled unavailable, never replaced by a default such as Paused, zero, or healthy.
- **AC-3**: The strategy section supports Sniper, Copy, Take Profit, Stop Loss, and Trailing Exit types. Users can filter the list by type, see each strategy’s name, type, lifecycle state, enabled state, and last update time, and open its strategy detail flow. Unsupported types are visibly unavailable and cannot be created or enabled.
- **AC-4**: A Create Strategy action opens the strategy creation flow. Create and detail flows are separate routes owned by strategy configuration. The page does not implement strategy rules or persistence itself.
- **AC-5**: Strategy enable, disable, edit, and other lifecycle changes are available only through the strategy detail flow and its accepted server contract. The list has no inline mutation control and does not optimistically change server state.
- **AC-6**: The emergency stop area shows validated state and opens a separate confirmation flow. The AI Bot page never activates or resumes emergency stop directly.
- **AC-7**: Signals and executions appear together in one chronological feed. Rows show event type, token or strategy, status, and time. The feed is paginated and uses stable ordering across event sources.
- **AC-8**: Initial loading uses section sized skeletons. A successful empty strategy response says “No strategies yet” and provides Create Strategy only when the server permits it. Source failure shows an explicit unavailable state. Refresh failure retains the last validated in memory content with a stale label and original source time.
- **AC-9**: The screen refreshes on focus, pull to refresh, and every 30 seconds while foregrounded, pausing the interval in the background. Concurrent refreshes are coalesced. No strategy, activity, or account data is persisted on device by this page.
- **AC-10**: The page reuses the existing Obsidian components, palette, typography, and spacing. It remains readable at phone widths and larger text sizes, with accessible names and at least 48 dp touch targets.

## Options considered

### Option 1: Extend the current AI Bot route in place

Replace the static card inside the existing `ai-bot.tsx` route with the cockpit sections, using the same screen shell and theme components. Add the real data sections as their domain contracts become available.

**Pros**:
- Keeps the established tab destination and navigation.
- Reuses the existing Obsidian layout and avoids a transition between duplicate AI Bot screens.

**Cons**:
- The route grows from a placeholder into a more capable screen.
- Full functionality still waits on the trading data contracts.

### Option 2: Add a parallel cockpit and switch later

Build a new route beside the current tab and switch the tab after the new screen is ready.

**Pros**:
- Allows an isolated prototype while the current route remains available.
- Could support a feature flag if a real rollout risk appears.

**Cons**:
- Creates duplicate routes and temporary navigation complexity for a small screen change.
- No rollout or migration need has been identified for the current placeholder.

### Option 3: Build bot controls and trading services inside this page feature

Add strategy storage, lifecycle logic, risk checks, emergency stop operations, and activity sources together with the screen.

**Pros**:
- The page could appear fully interactive in one delivery.

**Cons**:
- It combines several independently testable trading decisions and risks implementing them without accepted contracts.
- It duplicates the ownership already assigned to strategy, risk, paper trading, and emergency stop features.

## Decision

**Chosen option**: Option 1: Extend the current AI Bot route in place.

Keep this feature focused on the AI Bot screen and its client presentation. It reads server validated data and routes mutations to the separate strategy and emergency stop flows. No control becomes active before its owning API and safety rules are accepted and implemented.

## Rationale

The tab already exists, and Home will use it as the destination for the full activity feed and bot controls. A clear page structure can be designed now, but strategy transitions and emergency actions must remain owned by their domain contracts. This prevents a UI page from becoming a second place that defines trading behavior.

The current data sources do not exist. The page therefore distinguishes a successful empty result from a missing connection, and removes the current static paused and paper labels until those values come from the server.

## Feature design

**Data model sketch**:

This page adds no persistent entities or database migration. It renders view models assembled from the authenticated strategy configuration and lifecycle, emergency stop, signal, and execution contracts. Those contracts own field definitions and state enums.

The page needs these validated values:

- Bot summary: active mode, bot state, active strategy count, emergency stop state, and source time.
- Strategy row: stable strategy ID, display name, one of the five planned strategy types, lifecycle state, enabled state, and last update time.
- Activity row: stable event ID, source type, token or strategy label, event status, and event time.
- Each independently sourced section reports available or unavailable and its source timestamp. A stale value is a client state over a prior validated response, not a current server value.

Do not store these values on device. The UI does not compute strategy counts, lifecycle states, P&L, or event outcomes.

**Page structure**:

1. Page title and active mode status.
2. Bot summary card with bot state and active strategy count.
3. Emergency stop status with a confirmation entry action.
4. Strategy section with a Create Strategy action, type filter chips for All, Sniper, Copy, Take Profit, Stop Loss, and Trailing Exit, and a compact list of strategies. Order enabled strategies first, then most recently updated, then strategy ID ascending. Each row shows name, type, state, enabled status, and last update time. Tapping a row opens its detail flow.
5. Signals and executions feed, ordered newest first, with a Load More action when another page is available.

Strategy creation and details use separate routes owned by strategy configuration: `/(tabs)/ai-bot/strategies/new` and `/(tabs)/ai-bot/strategies/[strategyId]`. Emergency activation and resume use `/(tabs)/ai-bot/emergency-stop-confirmation`, owned by emergency stop. Until those routes exist, their entry actions are disabled with an unavailable explanation. Do not place inline toggles in strategy rows. A strategy’s detailed flow may enable or disable it only through its owning accepted server operation.

Reuse the existing `ObsidianScreen`, `ObsidianSurface`, `ObsidianText`, and `ObsidianStatusLabel` components where they fit. Add small strategy rows, type filter chips, and an activity row only if no shared component already serves the same purpose. Use no charts, illustrations, or external assets for this operational screen.

**State transitions**:

- First load: each section transitions from loading to available or unavailable.
- Refresh success: replace each available section with its validated response and source time.
- Refresh failure or an unavailable source response: retain the prior validated section for the current app session and mark it stale with its original source time. Without a prior value, show unavailable.
- A successful empty strategy list is distinct from an unavailable strategy source.
- App background pauses interval refresh; foreground or screen focus triggers a refresh.
- Logout, session expiry, account change, or app session end clears in memory values.

**API surface**:

This page adds no API endpoint and no mutation contract. It consumes the routes and schemas owned by the accepted strategy configuration, strategy lifecycle, emergency stop, signal, and execution features. Until those contracts exist, the associated section or action stays unavailable. The mobile client validates each response before rendering it. Authentication and subject scoping follow the accepted authentication and sessions spec; no owner ID is accepted from the client.

| Surface | Method | Source | Page behavior |
|---|---|---|---|
| Bot and strategy summary | Read | Strategy configuration and lifecycle contracts | Show validated status and strategy rows; show unavailable until connected |
| Signals and executions | Read with cursor, 25 items per page | Signal and execution contracts | Merge pages by event time descending, event type ascending, then stable source ID ascending |
| Create strategy | Navigate to `/(tabs)/ai-bot/strategies/new` | Strategy configuration contract | Disabled until route and server support exist |
| Edit strategy | Navigate to `/(tabs)/ai-bot/strategies/[strategyId]` | Strategy configuration contract | No local persistence or optimistic state |
| Enable or disable strategy | Navigate and submit through owning flow | Strategy lifecycle and risk contracts | Show the server result; do not change row state before validation |
| Emergency stop | Navigate and submit through owning flow | Emergency stop contract | Require its separate confirmation and server authorization |

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Show active mode | Paper or live label | Authenticated server selected mode; unavailable before authentication and mode selection exist |
| Show bot state and active count | State label and count | Bot and strategy service; no default paused state or zero |
| Show emergency stop | State label and confirmation action | Emergency stop service and accepted confirmation flow |
| Show strategy row | Name, type, lifecycle state, enabled state, update time | Validated strategy record from the strategy configuration and lifecycle APIs |
| Filter strategy list | Matching strategy rows | Validated strategy rows already loaded from server; selecting a type never invents records |
| Show activity row | Type, token or strategy, status, time | Validated signal or execution record; missing metadata falls back to a shortened mint from that record |
| Order activity | Newest first and stable tie order | Event time descending, event type ascending, stable source ID ascending |
| Show section freshness | Source time and stale label | Source timestamp from the corresponding feature; client clock only formats relative time |
| Open page destinations | Strategy create, strategy detail, emergency confirmation | Expo Router routes `/(tabs)/ai-bot/strategies/new`, `/(tabs)/ai-bot/strategies/[strategyId]`, and `/(tabs)/ai-bot/emergency-stop-confirmation`; actions remain unavailable until those routes exist |

**Key invariants**:

- Never display the current static “Paused” or “Paper mode” values as live server facts.
- Never show fabricated strategy records, counts, activity, or state transitions.
- Never allow mode changes, inline strategy mutation, or direct emergency stop activation from this page.
- Every state change is validated and authorized by the owning server feature. The page does not optimistically present a successful change.
- Paper and live strategy data remain separate according to the server selected mode.
- Stale values retain their original source time and are cleared on logout, account change, or app session end.
- The activity feed has a bounded cursor page and never loads unbounded history in one request.

**Security model**:

The page and all strategy or activity reads require the accepted authentication session and use the server derived subject. The client cannot supply an owner ID. Live actions remain unavailable until the authentication, risk, strategy lifecycle, and live authorization features provide their required checks. This page stores no credentials or durable account data.

**Critical test scenarios**:

- The page renders loading, available, successful empty, unavailable, and stale states without using static bot or mode values, verifying **AC-1**, **AC-2**, and **AC-8**.
- Each of the five type filters returns only matching loaded rows and preserves the server provided strategy fields, verifying **AC-3**.
- Create and strategy row actions route to their owning flows; actions are unavailable before those flows exist, verifying **AC-4** and **AC-5**.
- Strategy controls do not mutate page state until the server validates the result, verifying **AC-5**.
- Emergency stop opens its separate confirmation flow and never activates directly from this screen, verifying **AC-6**.
- Signal and execution records merge newest first with deterministic ties and cursor pagination, verifying **AC-7**.
- Refresh failure preserves the prior validated section with its original time; logout clears cached values; background pauses the timer, verifying **AC-8** and **AC-9**.
- Screen reader labels, 48 dp targets, and larger text keep filters, actions, and rows usable, verifying **AC-10**.

## Build plan

Use the project Tracer Bullet approach. Do not put the page on mock records. First connect one real strategy read through its accepted server contract and the existing tab. Then add the remaining sources and controls as their owning features are completed.

1. Replace the static AI Bot placeholder with the section layout, accessible filters and rows, skeletons, empty and unavailable states, and Discover compatible styling. Keep all data and mutations unavailable until validated sources exist. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-8**, and **AC-10**.
2. Connect one configured strategy from the accepted strategy API through the client validation layer into the list and detail route. Add type filtering and source freshness without local mutation. Satisfies **AC-3**, **AC-4**, and **AC-5**.
3. Connect bot summary, remaining strategy types, and validated lifecycle operations after the strategy and risk contracts are accepted. Keep controls within their detail flow and show server outcomes. Satisfies **AC-2**, **AC-3**, and **AC-5**.
4. Connect emergency stop status and confirmation navigation after its owning spec and route are built. Satisfies **AC-6**.
5. Connect the paginated signals and executions feed, then add focus, pull, foreground refresh, stale retention, and session clearing. Satisfies **AC-7**, **AC-8**, and **AC-9**.

## Consequences

**Positive**:
- The AI Bot tab has one clear job and becomes the destination for the full activity feed from Home.
- Strategy rules and safety checks remain with their owning backend features.
- The screen can show its layout before its data is ready without suggesting the bot is active or stopped.

**Negative / tradeoffs**:
- The page cannot offer full strategy management until authentication and the strategy, risk, activity, and emergency contracts exist.
- Some users will see unavailable states while those features are being built.

**Neutral**:
- This page adds no database migration, new package, or durable device cache.
- It replaces a static paused placeholder with a real state presentation.

## Follow-up

- [ ] Accept authentication and sessions before enabling private strategy and activity reads.
- [ ] Define and build strategy configuration, lifecycle, and risk contracts before enabling strategy mutations.
- [ ] Define and build the emergency stop flow before enabling its page action.
- [ ] Define and build signal and execution read contracts before showing activity.
- [ ] Enroll the AI Bot page as a standalone scope feature if it should be tracked separately from strategy configuration.
