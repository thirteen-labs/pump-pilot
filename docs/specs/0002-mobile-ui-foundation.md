# 0002. Mobile UI foundation

**Date**: 2026-12-06
**Status**: In Progress

## Summary

This decision defines Pump Pilot's dark visual system and five tab mobile shell. It uses Expo Router Tabs with Iconoir icons and locally bundled Inter fonts. The first screens use honest empty states, while market and paper trading actions wait for real data.

## Context

> Premise note: The chosen Home to Discover to token detail to paper preview path cannot run end to end before market data is connected. This foundation will define the routes and their empty states, then leave token actions inactive until real data is available.

The current Expo 58 app has a single Home screen, a root stack, shared theme helpers, and automatic light and dark styling. The confirmed product direction is Android first, always dark, and paper trading first. The supplied Obsidian Quantum UI specification is the visual source of truth. No separate `design.md` or design file exists.

The navigation foundation needs five persistent destinations: Home, Discover, AI Bot, Portfolio, and Settings. Market, account, and bot data are not connected in this slice. Invented token data, balances, or profit and loss would mislead users, and any network, wallet, or trading behavior would exceed the current scope.

## Requirements

**User stories**:

* As an individual Solana trader, I want a clear mobile shell so I can explore Pump Pilot without seeing invented financial information.
* As a trader using paper mode, I want bot and portfolio states to be clear so I do not mistake a visual preview for an active trading system.

**Acceptance criteria**:

* **AC-1**: The app uses the always dark Obsidian Quantum palette and Inter typography on every screen, regardless of the device appearance setting.
* **AC-2**: An Expo Router tab bar presents Home, Discover, AI Bot, Portfolio, and Settings in that order, with a meaningful Iconoir icon and visible label for each destination.
* **AC-3**: Each of the five tabs has a useful first screen. Home links to Discover and shows “Market data is not connected yet.” with an “Explore Discover” action. Discover shows “No market data yet.” and “Token discovery will be available when market data is connected.” Portfolio shows “No portfolio data yet.” and “Portfolio details will appear when paper trading is available.” AI Bot shows Paused, Paper mode, and “Bot controls are not available yet.” Settings shows “Settings will appear as app features are added.”
* **AC-4**: Token detail and paper preview have root stack route shells. Each accepts an optional `mintAddress` query parameter. Missing or empty context, or absent market data, shows an unavailable state and a “Back to Discover” action. Native back navigation returns safely. No token action is enabled until a later feature supplies real market data.
* **AC-5**: No screen displays fabricated token names, prices, balances, holdings, profit, loss, performance, or account identity.
* **AC-6**: Surfaces use the specified dark translucent fills and decorative borders. Blur is an optional enhancement only where the platform supports it. Android remains legible without blur.
* **AC-7**: The shell respects safe areas, screen reader labels, text scaling, reduced motion, and accessible contrast. Text wraps without clipping or a maximum scale. Interactive targets are at least 48 dp.
* **AC-8**: This foundation makes no server requests, stores no account or trading data, connects no wallet, signs no transaction, and creates no order. The screens remain usable offline.

## Options considered

### Option 1: Expo Router NativeTabs with root stack routes

Use the native tab bar for the five main destinations and push token detail and paper preview above the tab shell.

**Pros**:

* Uses Expo Router, which is already installed and is the project's navigation pattern.
* Gives Android native tab behavior and accessibility without maintaining custom tab state.
* Uses platform symbol names for Android and iOS without adding an icon package.

**Cons**:

* The native tab bar limits control over a custom floating glass shape.
* Tab bar appearance differs between Android and iOS.

### Option 2: Expo Router custom tabs

Build the tab bar and tab state with Expo Router's headless custom tab components.

**Pros**:

* Gives precise control over the supplied Obsidian glass treatment and layout.
* Can keep the same custom appearance on both mobile platforms.

**Cons**:

* Requires the app to own tab selection, accessibility behavior, and safe area details.
* Adds custom navigation behavior where the design does not require it.

### Option 3: Expo Router Tabs with Iconoir

Use Expo Router Tabs with custom styling and Iconoir icons, and push token detail and paper preview above the tab shell.

**Pros**:

* Supports the requested Iconoir icons and custom tab styling.
* Keeps navigation configuration within Expo Router.

**Cons**:

* Uses a JavaScript tab navigator instead of the platform's native tab bar.
* The tab bar appearance is controlled by the app rather than the operating system.

## Decision

**Chosen option**: Option 3: Expo Router Tabs with Iconoir and root stack routes.

Use Expo Router Tabs for the five destinations and push token detail and paper preview screens above the tabs. Use the installed Iconoir React Native package for tab icons. Bundle Inter font files with the Expo Font config plugin. Use React Native StyleSheet and shared theme tokens.

**Implementation skills**: `vercel-react-native-skills` (Vercel, user installed at `C:\Users\obsid\.agents\skills\vercel-react-native-skills\`)

## Rationale

The app is Android first, already uses Expo Router, and needs only five persistent destinations. The user chose Expo Router Tabs with Iconoir, so the app can use its requested icon set and style the tab bar consistently with the Obsidian design. Expo Router manages tab selection and screen navigation.

The installed Iconoir and Expo Font packages cover the confirmed icon and type choices. The installed glass effect package is not an Android blur solution, so blur cannot be a requirement for readable surfaces. Local font files and simple fallback fills preserve the $0 development constraint and keep the shell usable offline.

## Feature design

**Data model sketch**:

No persisted data model is required. Route parameters are temporary navigation context. Account, market, bot, and portfolio data belong to later feature decisions.

**State transitions**:

| From | To | Rule |
|---|---|---|
| Home | Discover | The Explore action opens the Discover tab. |
| Any tab | Any other tab | The Expo Router tab bar selects the requested destination. |
| Discover | Token detail | Available only after a later market feature supplies a real token. |
| Token detail | Paper preview | Available only after real token data is supplied. |
| Token detail or paper preview | Previous screen | Native back returns to the previous route and retains tab state. |

AI Bot remains Paused in Paper mode for the whole foundation. There is no bot state transition or order flow.

**Screen and route contract**:

| Route | Initial content | Allowed behavior and source |
|---|---|---|
| `/(tabs)/index` | Home title, a `#141D2A` surface at 88% opacity, “Market data is not connected yet.” and “Explore Discover”. | Static UI copy. Explore opens Discover. No account greeting or financial figures. |
| `/(tabs)/discover` | “No market data yet.” and “Token discovery will be available when market data is connected.” | Static UI copy. No token rows, prices, filters, or retry action. |
| `/(tabs)/ai-bot` | Paused and Paper mode labels on a `#1B2939` surface at 92% opacity, then “Bot controls are not available yet.” | Static initial mode. Use `#F4F7FB` for the heading and `#B8C4D4` for supporting text. No start, stop, strategy, or execution control. |
| `/(tabs)/portfolio` | “No portfolio data yet.” and “Portfolio details will appear when paper trading is available.” | Static UI copy. No holdings, balance, or profit and loss. |
| `/(tabs)/settings` | One static message card with “Settings will appear as app features are added.” | Static UI copy. No list rows, simulated settings controls, or account details. |
| `/token-detail?mintAddress=<value>` | “Token details are unavailable.” and a “Back to Discover” action when market data is absent. | Optional `mintAddress` query parameter only. Missing or empty context shows the unavailable state. No token name, symbol, address, or price is shown. |
| `/paper-preview?mintAddress=<value>` | “A preview needs real token data. No order has been placed.” and a “Back to Discover” action when market data is absent. | The same optional `mintAddress` query parameter passed from token detail. Missing or empty context shows the same unavailable state. No quote, order size, balance, or order is produced. |

The tab order is Home, Discover, AI Bot, Portfolio, Settings. Iconoir icons are HomeSimple, Search, Sparks, Coins, and Settings. Labels remain visible, and icons do not carry meaning without their text labels.

**Visual tokens**:

| Token group | Values |
|---|---|
| Background | `#080B12` base, `#0D121C` raised |
| Surface | `#141D2A` at 88% opacity, `#1B2939` at 92% opacity |
| Accent | `#00D9FF` Electric Cyan, `#B6FF3B` Neon Lime |
| Status | `#19E68C` profit, `#FF5268` alert, `#A78BFA` signal |
| Text | `#F4F7FB` primary, `#B8C4D4` secondary, `#94A3B8` muted |
| Border | `#718096` at 18% opacity, decorative only |
| Tabs | `#00D9FF` selected, `#94A3B8` unselected |
| Spacing | 4, 8, 12, 16, 24, and 32 dp |
| Type sizes | 12, 14, 16, 20, 24, and 32 sp |
| Inter weights | 400, 500, 600, and 700 |
| Surface corners | 12, 16, and 20 dp, with a full pill only for compact status labels |
| Elevation | No drop shadow. Surface layering uses fill and border only. |

Profit and alert colors only represent real status data when a later feature supplies it. Do not use them to imply a result in an empty state.

**Layout and accessibility**:

* Use 20 dp screen margins, 16 dp card padding, 16 dp section gaps, and 24 dp between a heading and its content.
* Center empty state content in the space below the screen heading. Let its container grow with text instead of setting a fixed height.
* Let system text scaling increase text size. Wrap text and let cards grow; allow the screen to scroll when its content no longer fits.
* Keep tab labels visible. Do not shrink or clip labels to fit. Keep controls at least 48 dp high.
* Use no custom motion or animated feedback. Keep Expo Router's default navigation transitions. If custom motion is added in a later feature, disable it when the system has Reduce Motion enabled.
* Text colors must meet 4.5 to 1 contrast on all named surfaces. Borders are decorative and never the only way to distinguish a control or state.

**Screen composition and shared components**:

* Each tab uses a safe area screen container, a clear screen heading, and one focused content region.
* Home presents a status card with “Market data is not connected yet.” followed by “Explore Discover”.
* Discover shows “No market data yet.” and “Token discovery will be available when market data is connected.” It has no retry action.
* Portfolio shows “No portfolio data yet.” and “Portfolio details will appear when paper trading is available.”
* AI Bot shows Paused and Paper mode, followed by “Bot controls are not available yet.”
* Settings contains one static message card with “Settings will appear as app features are added.” It has no list rows or placeholder controls.
* Token detail shows “Token details are unavailable.” Paper preview shows “A preview needs real token data. No order has been placed.” Both provide “Back to Discover”.
* Home, Discover, Portfolio, Settings, token detail, and paper preview use `#141D2A` at 88% opacity. The AI Bot status card uses `#1B2939` at 92% opacity. The border is `#718096` at 18% opacity and is decorative only.
* Shared pieces are theme tokens, screen container, screen heading, surface card, empty state, status label, action button, and a typed FlashList wrapper for future data-backed lists. Keep empty foundation screens free of placeholder list items. Extend existing themed components where practical instead of adding a styling framework.

The token detail route receives `mintAddress` from the future Discover result and can also be opened directly as `/token-detail?mintAddress=<value>`. The paper preview route receives the same parameter from token detail and can also be opened directly as `/paper-preview?mintAddress=<value>`. Both parameters are optional so a direct opening without context can show an unavailable state instead of failing route resolution. This foundation treats any supplied address as opaque and displays no address text. It does not validate the address or fetch data; the later Market feature owns address validation and data lookup. All supplied addresses still show unavailable until that feature exists.

Use these Iconoir icons for the tab destinations:

| Tab | Iconoir icon |
|---|---|
| Home | `HomeSimple` |
| Discover | `Search` |
| AI Bot | `Sparks` |
| Portfolio | `Coins` |
| Settings | `Settings` |

**Assets**:

Use no remote imagery, placeholder image service, or sample chart. Use Iconoir icons and text. Chart design and chart library selection wait until real market data is in scope.

**API surface**:

No API endpoints or network calls are part of this foundation.

**Value sourcing**:

| Screen action | Value shown | Source |
|---|---|---|
| Render each tab | Tab title and explanatory copy | Static screen copy in the mobile app |
| Render AI Bot | Paused and Paper mode labels | The confirmed initial UI state, not a running bot |
| Render token detail | Unavailable state | `mintAddress` route parameter and static empty state; the address is not displayed |
| Render paper preview | Unavailable state | `mintAddress` route parameter and static empty state; the address is not displayed |
| Render Home, Discover, Portfolio | Neutral status and empty copy | Static screen copy; no financial or market values |

**Key invariants**:

* The color scheme stays dark even when the device uses light appearance.
* No empty state is populated with fabricated financial or market values.
* Blur never determines text contrast or layout.
* Route addresses are navigation context only and are not displayed or validated in this foundation.
* Paper preview never creates an order or implies that a transaction occurred.
* The bot remains paused and noninteractive in this foundation.

**Security model**:

No authentication, wallet key, signing, or protected action is included. The only route context is a public token address. Do not add credentials, local account persistence, or order access as part of this UI work. Authentication and protected route behavior remain governed by the separate authentication feature.

**Configuration required**:

* Bundle local Inter font files through the installed Expo Font config plugin. Add regular, medium, semibold, and bold faces to the mobile app assets.
* Set the app interface style to dark and the status bar content to light. Use the Obsidian base color for app surfaces and the launch background.
* No new package, environment variable, paid service, or hosted API is needed.

**Critical test scenarios**:

* Launch with the device in light appearance and confirm all screens and status bar remain legible in the dark theme, verifying **AC-1**.
* Select every tab and confirm order, labels, icons, and selected state, verifying **AC-2**.
* Visit all five initial screens and confirm empty states contain no sample financial or market values, verifying **AC-3** and **AC-5**.
* Open token detail without usable market data and paper preview without a quote, then return with native back, verifying **AC-4**.
* Confirm AI Bot stays Paused in Paper mode and offers no executable control, verifying **AC-5** and **AC-8**.
* Run on Android without blur support and confirm all surfaces remain readable, verifying **AC-6**.
* Check screen reader labels, large text without clipping, contrast, safe areas, 48 dp targets, and the absence of custom motion, verifying **AC-7**.
* Use the shell offline and confirm it makes no request and retains no financial data, verifying **AC-8**.

## Build plan

1. Establish the Obsidian tokens, local Inter faces, always dark app styling, and a working Home to Discover path through Expo Router Tabs with Iconoir. This proves the visual system and navigation together, satisfying **AC-1**, **AC-2**, **AC-3**, and **AC-6**.
2. Add the AI Bot, Portfolio, and Settings shells, then add token detail and paper preview stack routes with unavailable states and no active actions. This extends the same end to end shell without inventing data, satisfying **AC-3**, **AC-4**, **AC-5**, and **AC-8**.
3. Apply safe area, text scaling, labels, contrast, and reduced motion behavior across the routes. Validate the Android layout without relying on blur, satisfying **AC-6** and **AC-7**.

## Consequences

**Positive**:

* The app has a consistent mobile identity and navigation without adding dependencies or operating costs.
* Users can explore the screen structure without being shown invented balances or trading outcomes.
* Expo Router manages tab selection and screen navigation, while Iconoir provides a consistent icon set.

**Negative / tradeoffs**:

* The tab bar uses a JavaScript navigator rather than the operating system's native tab bar.
* The main token to paper preview path remains inactive until real market data is built.
* Web visual parity is not part of this mobile feature.

**Neutral**:

* The existing automatic light and dark theme behavior will be replaced by the confirmed always dark design.
* The Expo app remains at the repository root. Build this feature under the existing `src/app`, `src/components`, `src/constants`, and `src/hooks` paths.

## Follow-up

* [ ] Capture the relevant React Native skill in the project guidance before implementation. The root `AGENTS.md` has no `Agent skills` section, and the skill's navigation and accessibility guidance shaped this decision.
* [ ] Design authentication and session behavior before adding protected routes or account specific settings.
* [ ] Choose a chart approach when real market data and token charts enter scope.
* [ ] Coordinate implementation with [the workspace and build spec](0001-workspace-and-build-setup.md), which keeps the Expo app at the repository root.
