# 0013. Alerts and notification preferences

**Date**: 2026-12-08
**Status**: In Progress

## Summary

Alerts adds an authenticated in app inbox and a notification preferences screen. The inbox covers fills, risk events, bot and system events, and account security events, while push preferences control only device push delivery. The page uses Expo Notifications for permission state and push tap handling, and the Push Alerts feature owns delivery, records, and API contracts.

## Context

Settings currently shows placeholder Push alerts and Risk notifications switches. The product scope already calls for an in app alert list, Android push delivery, and notification taps that open relevant routes, but the push service and its data contract are not yet designed.

Users need to review past alerts even if they turn off push. Account event history and delivery preferences are private. The OS permission is device specific, while category preferences are account settings. Push banners must stay useful without exposing balances, trade amounts, wallet addresses, credentials, or raw service errors on a lock screen.

## Requirements

**User stories**:
- As a signed in trader, I want to review recent fills, risk, bot, system, and security alerts so that I can understand important events.
- As a signed in trader, I want to choose which categories can send push notifications so that device alerts match my needs.
- As a user, I want notification taps to open the relevant safe page so that I can act on an alert without searching for its context.

**Acceptance criteria**:
- **AC-1**: The app provides an authenticated Alerts inbox at `/alerts` and notification preferences at `/alert-preferences`. Users can open the inbox from a bell on Home and a row in Settings; the inbox links to preferences.
- **AC-2**: Signed out users see a sign in prompt for both screens. Sign in restores the requested route. Alert records and preferences are scoped to the authenticated account on the server.
- **AC-3**: The inbox includes fills from Trading, risk events from Risk, bot events from Strategy, user visible service incidents from Operations, and account security events from Authentication, newest first. Each category remains unavailable until its source contract exists. A failed category source is marked unavailable while healthy sources remain visible. Rows show safe category, title, summary, event time, and read state. A resolved empty inbox differs from loading, unavailable, offline, and refresh error states.
- **AC-4**: Inbox filters include All or Unread and one category at a time for Fills, Risk, Bot/System, or Security. Defaults are All read state and All categories. Filters combine, and changing either resets the cursor. Pagination uses an opaque cursor with `createdAt` descending and `alertId` ascending, 25 items by default and at most 50, and does not duplicate or reorder rows across pages. The Home badge is the account's total unread count, independent of current inbox filters.
- **AC-5**: Opening a row immediately opens a sanitized detail sheet and requests a read update. The row changes to read only after server confirmation; on failure it remains unread and offers retry. Details may include server supplied token or strategy labels, SOL amounts, fee state, status, and event time when available. Wallet addresses, credentials, raw logs, stack traces, and internal diagnostics are never shown.
- **AC-6**: The detail sheet has an explicit Open related page action. A push payload contains an opaque alert ID, safe category title, and safe summary, not a destination URL. The app fetches and validates the alert under the current session before routing. Fills open `/(tabs)/portfolio?mode=<paper|live>&activityId=<id>`; risk opens `/alerts?alertId=<id>` and may link to AI Bot; bot opens `/(tabs)/ai-bot`; system opens `/status`; security opens `/sessions`. If signed out, restore `/alerts?alertId=<id>` after sign in, fetch the alert again, then route. Missing or unbuilt destinations open inbox detail. Push taps are handled from a running app and from a cold launch.
- **AC-7**: Mark all read updates every unread alert matching the current filters across all pages and offers Undo for five seconds. The server returns an operation ID and exact changed alert IDs; Undo reverts only those alerts that remain changed by that operation. Failed read changes keep the previous state and offer retry.
- **AC-8**: Notification preferences have an account level master Push switch and separate Fills, Risk, Bot/System, and Security switches. These control push delivery only; eligible alerts still appear in the in app inbox. The master is off by default. At first opt in, Risk and Security are on, while Fills and Bot/System are off.
- **AC-9**: Push permission is requested only after an explicit user opt in action, never at first launch. The screen distinguishes permission not requested, granted, denied, and blocked. If the OS will not show the prompt again, or the Android `pump-pilot-alerts` notification channel is disabled, it offers an Open device settings action. On Android, create the channel named Pump Pilot Alerts with ID `pump-pilot-alerts` before requesting permission.
- **AC-10**: Preference changes save immediately and show the server confirmed state. A save failure restores the previous switch state and offers retry. Permission state is device specific and is rechecked when the app returns from device settings. If permission is granted but token acquisition or registration fails, show push as unavailable on this device and offer retry.
- **AC-11**: Push banners use a safe category title and brief server supplied summary only. They exclude balances, trade amounts, wallet addresses, credentials, and raw error text.
- **AC-12**: The inbox refreshes on focus, pull to refresh, and every 30 seconds while foregrounded; it pauses in the background. Transient failure retains the last validated in memory inbox with a stale label. Session expiry or account change clears private alert data.
- **AC-13**: Push tokens are not displayed or logged by the UI. Device token registration is tied to the authenticated account, refreshed when the Expo token rotates, and marked unavailable when the push provider reports the token invalid. Sign out must detach the registration from the account before completing; if detachment cannot be confirmed, remain signed in and offer retry. A new account cannot use the device token until detachment succeeds.
- **AC-14**: Both screens use the existing Obsidian shared components and theme tokens, with accessible labels, selected and disabled states, text scaling, and touch targets of at least 48 dp.

## Options considered

### Option 1: Inbox plus account preferences

Provide a filterable in app inbox with a separate preferences screen for push delivery.

**Pros**:
- Keeps event history available when push is disabled.
- Separates account preferences from device permission state.

**Cons**:
- Requires both event reads and preference mutations from the push service.

### Option 2: Device push only

Deliver notifications to the OS without an in app event inbox.

**Pros**:
- Requires less mobile UI and storage behavior.

**Cons**:
- Users lose access to events after dismissing a push banner.
- There is no consistent place to review events when push is disabled.

### Option 3: In app inbox only

Record events in the app but do not add system push preferences.

**Pros**:
- Does not require OS permission or device token handling.

**Cons**:
- Users must open the app to see time sensitive events.

## Decision

**Chosen option**: Option 1: Inbox plus account preferences

Build the authenticated inbox and account level push preferences. Keep the inbox independent of push delivery preferences, use an explicit OS permission opt in, and route only through validated internal destinations.

**Implementation skills**: `expo-overview` (`expo/skills`, `.agents/skills/expo-overview/`), `expo-data-fetching` (`expo/skills`, `.agents/skills/expo-data-fetching/`)

## Rationale

The existing Settings placeholders already imply both push and risk controls, and scope #24 expects an in app alert list as well as device delivery. An inbox that records eligible events while push is off gives the user a complete history. The separate device permission state and account preference state prevent an OS denial from being mistaken for a saved account choice.

## Feature design

**Data model sketch**:

This UI feature adds no database entities. The Push Alerts service owns alert records, account read state, account category preferences, device token registration, delivery state, retention, and API response schemas. The app keeps alert rows and preference responses in memory for the current session only.

**State transitions**:

- Inbox: `loading → available | empty | unavailable`; refresh failure with cached rows becomes `stale`; session expiry clears rows and returns to sign in.
- Read action: `unread → read` after server confirmation. Mark all read may be reversed for the affected set for five seconds.
- Push preference: `off → opt_in_prompt → permission_request → token_registration → account_preference_saved`; denial leaves the account preference off and shows retry or device settings according to OS permission state. Registration failure leaves the account preference unchanged and offers retry.
- Order of operations on Android: ensure the notification channel exists, then read permission, then request permission only after the explicit Enable notifications action.
- Notification tap: `received → validate route key → open allowed destination | open inbox detail fallback`. A signed out user follows the auth route restoration flow.

**API surface**:

This UI feature creates no endpoints. Feature #24 Push Alerts must provide the following authenticated operations before the associated controls are enabled:

| UI operation | Required service values or result | Auth | Failure behavior |
|---|---|---|---|
| List alerts | `alertId`, category, safe title and summary, `createdAt`, `readAt`, optional allowlisted destination key and sanitized detail, per category `available`, `empty`, or `unavailable` source state, response `asOf`, next cursor, global unread count | Authenticated subject | Preserve last validated page as stale on transient failure; clear on 401; distinguish unavailable sources from empty ones |
| Mark one read | Alert ID and confirmed read state | Authenticated subject | Keep unread state and offer retry on failure |
| Mark all read | Current read and category filters; operation ID and exact changed alert ID set | Authenticated subject | Applies across all pages to unread rows matching filters; keep prior state on failure |
| Undo mark all read | Operation ID | Authenticated subject | For five seconds, revert only rows changed by that operation; idempotent and safe if some rows have since changed |
| Save preferences | Master and per category booleans, updated preference version | Authenticated subject | Restore previous switch state on failure |
| Register, rotate, invalidate, or detach device | Expo push token submitted by the app and registration result bound to current authenticated account | Authenticated subject | Never display token; refresh registration after token rotation, mark provider rejected tokens invalid, and show unavailable push state if acquisition or registration fails |
| Fetch tapped alert | Opaque alert ID from notification response | Authenticated subject | Fetch current alert after session restoration; missing or unauthorized alert opens inbox, never trusts payload details |
| Resolve push destination | Typed key `fill_history`, `risk_alert_detail`, `ai_bot`, `status`, or `sessions`, with validated route parameters (`mode` is `paper` or `live` for fills) from the authenticated alert record | Authenticated subject | Unknown or unbuilt destination opens inbox detail, never arbitrary URL |

Event source ownership is explicit: Paper Trading fills and the live execution service supply fill alerts; Risk supplies risk events; Strategy supplies bot events; Operations supplies only user visible service incidents; Authentication supplies account security events. The alert list returns a per category source state, so a category with no source contract is unavailable rather than empty. Portfolio is the read destination for fills, not a second event source.

Expo Notifications supplies device permission status, Expo push token acquisition, push response listeners, and Android notification channels. The app sends the token to the authenticated Push Alerts service, which owns registration records and delivery. It refreshes registration when the Expo token rotates and marks registrations inactive when the provider reports an invalid token. The SDK 58 documentation recommends `expo-notifications` `~58.1.11`; install the SDK compatible version with `npx expo install expo-notifications`. Remote push requires a development build on Android; Expo Go can exercise inbox UI but not remote push delivery.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Show inbox row | Category, title, summary, time, read state | Validated alert list response from Push Alerts, scoped by authenticated subject |
| Show inbox freshness | Last successful fetch time and stale label | Response `asOf`; client refresh attempt time determines whether retained data is stale |
| Filter inbox | Matching categories and unread alerts | User filter plus validated loaded pages; server cursor is reset when filters change |
| Show unread count | Unread badge on Home bell and inbox | Server returned unread count; never inferred from a partial page |
| Show alert detail | Safe event detail and destination action | Allowlisted sanitized fields and destination key from the alert response |
| Mark read | Updated row state | Server confirmed read mutation; local state does not change permanently before confirmation |
| Show account preferences | Master and four category values | Authenticated Push Alerts preference response; initial defaults from this spec until first saved change |
| Show device permission | Permission status and whether the OS allows another prompt | `expo-notifications` permission response, including `canAskAgain` |
| Show Android channel state | Whether the app notification channel is enabled | `expo-notifications` channel state; disabled channel shows device settings action even if app permission is granted |
| Enable push | Permission request and device setup state | Explicit user action, Expo Notifications; account preference saved only after permission is granted |
| Show push banner | Category title and safe summary | Sanitized Push Alerts payload; no financial or credential details |
| Open destination | Internal route and parameters | Allowlisted destination key from alert source; validate against application routes before navigation; mark push tapped alert read after server confirmation |

**Key invariants**:
- In app alerts are recorded independently of the user's push preference.
- Alert source categories map to their owning feature and remain unavailable until that source provides its contract; an unavailable source is never shown as an empty category.
- Category preferences are account level; OS permission is per device.
- A push preference cannot make an OS denied device permission look granted.
- Push opt in is explicit. No permission prompt appears on first launch or merely by opening the inbox.
- A saved account preference does not imply that a particular device has permission or a registered token; show those states separately.
- On Android, create a notification channel before requesting permission and recheck channel state when the app resumes. A disabled channel means push is unavailable on this device even if OS app permission is granted.
- Alert records and push preferences are private to the authenticated subject. Device registration is detached before sign out completes or an account changes.
- Alert details and push content use allowlisted fields. The payload contains an opaque alert ID and safe banner text; private alert data and route destination are fetched from the server after authentication. No arbitrary URL from a push payload is navigated.
- Read and preference state changes are server confirmed; a failed mutation does not masquerade as saved.
- Alert data is memory only on device and is cleared on sign out, session expiry, or account change.
- A sign out or account switch completes only after the server confirms the prior account's push registration is detached; a failed detach keeps the current session and offers retry.

**Security model**:

Both screens and all inbox or preference API operations require a valid session. The server derives the account subject and ignores any client supplied owner. Push payloads are limited to safe text and opaque alert identity or route key. The client never displays or logs push tokens. Sign out or account change detaches the device token from the previous account before another session can receive private events. The app validates a route key against an internal allowlist before navigation. Token acquisition or registration failure never claims that this device can receive pushes.

**Configuration required**:
- Add the Expo Notifications config plugin and EAS push credentials only in the Push Alerts delivery feature. Credentials remain in build and service configuration, never in client source.

**Critical test scenarios**:
- Happy path: sign in, browse all and unread filters, mark an alert read, undo Mark all read, edit per category preferences, allow push, and open an alert destination, verifying **AC-1** through **AC-10**, **AC-14**.
- Permission denial: keep master preference clear, show blocked state and device settings action when the OS disallows another prompt, then refresh status after returning, verifying **AC-9**, **AC-10**.
- Privacy: verify a push payload contains only category and safe summary, and no account event or token is shown after logout or account change, verifying **AC-2**, **AC-11**, **AC-13**.
- Failure case: inbox refresh fails after loaded data and a preference save fails; mark rows stale and restore prior switches with retry, verifying **AC-7**, **AC-10**, **AC-12**.
- Routing: a valid push destination opens the right screen; unknown route keys fall back to inbox detail, and a signed out push restores only an allowlisted route after sign in, verifying **AC-6**.

## Build plan

1. Add the Alerts inbox and preferences routes, Home bell, Settings entry, authentication handoff, and explicit loading, empty, error, and stale states, satisfying **AC-1**, **AC-2**, **AC-12**, **AC-14**.
2. Connect the private cursor paginated inbox, filters, unread count, sanitized detail sheet, read state, Mark all read, and Undo, satisfying **AC-3**, **AC-4**, **AC-5**, **AC-7**, **AC-12**.
3. Add account preference controls with server confirmed immediate saves, category defaults, and clear device permission states with explicit OS opt in, satisfying **AC-8**, **AC-9**, **AC-10**.
4. Integrate Expo Notifications response handling, validated in app route destinations, safe push payload display, and account bound token cleanup on sign out, satisfying **AC-6**, **AC-11**, **AC-13**.
5. Apply the shared Obsidian components and accessibility behavior, then verify the complete inbox, preference, permission, and push tap flows on a development build, satisfying **AC-1** through **AC-14**.

## Consequences

**Positive**:
- Users can review important events even when they do not allow push notifications.
- Account preferences and device permission have separate, accurate states.
- Push banners avoid exposing sensitive trading information on a lock screen.

**Negative / tradeoffs**:
- This UI depends on the separate Push Alerts service, authentication, and event producers.
- Remote push requires an Expo development build on Android; Expo Go alone is insufficient for that part of verification.
- Undo and read state require server mutations and stable alert IDs.

**Neutral**:
- Alert history and preferences remain server owned; the app keeps only session memory.
- No new mobile database or analytics endpoint is added by this UI feature.

## Follow-up

- [ ] Define alert categories, event retention, unread semantics, push payloads, idempotent read mutations, device token cleanup, and route key ownership in Push Alerts (#24).
- [ ] Ensure auth sign out and account switch detach the old account's push registration before completing.
- [ ] Keep push preference controls unavailable until the server preference contract exists; local OS permission status can still be shown.

## References

**Project sources** (verifiable, in this repo):
- `AGENTS.md` (Expo Router, SDK version, and mobile implementation rules)
- `docs/specs/0005-settings-appearance-and-about.md` (Settings location and shared theme components)
- `docs/specs/0010-authentication-screens/index.md` (authenticated routes and destination restoration)
- `docs/scope/product.md` (Push Alerts feature #24)

**Links** (web verified only, `sources+links` level only):
- Expo Notifications SDK 58: https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
