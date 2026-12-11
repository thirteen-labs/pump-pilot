# Product epic

## Product surfaces

### 22. Dashboard and analytics · in-progress · GA

Show paper or live mode, exposure, P&L, bot status, strategies, positions, signals, execution events, and emergency stop status.

**Done when:** every number reflects validated server state and stale, offline, paper, and live states are unmistakable.

**Spec**: [0008](../specs/0008-home-dashboard/index.md)

Code in `src/app/(tabs)/index.tsx`, `src/components/home-dashboard.tsx`, and `src/features/home/dashboard.ts`.

- [x] Design the dashboard (spec): `/architect dashboard and analytics`
- [ ] Build it: `/develop dashboard and analytics`
  - [x] Build the Home section layout, skeletons, explicit unavailable and empty states, routes, and accessible compact previews (**AC-1** to **AC-6**).
  - [x] Add the authenticated aggregate response with per section status, source timestamps, partial failures, and exact SOL values (**AC-2**, **AC-6**, **AC-8**, **AC-9**). Built 2026-12-11: `GET /api/dashboard` projects the server paper account into per-section available/unavailable states with source `asOf` timestamps and exact SOL decimal strings; positions are valued from live bonding-curve spot reads (unvalued positions keep null exposure/P&L, totals stay null unless every position is valued). Verified by live HTTP smoke and unit tests (`tests/home/dashboard.test.ts`).
  - [ ] Connect bot, emergency stop, strategy, positions, signal, and execution sources as their contracts become available (**AC-3** to **AC-5**). Positions and paper execution activity are connected; bot/emergency/strategy sections stay unavailable until #12/#13/#16/#17 contracts exist.
  - [x] Add in memory snapshot handling and focus, pull, and foreground interval refresh with stale and session reset behavior (**AC-7**, **AC-8**). Built 2026-12-11: in-memory snapshot (never persisted), focus + pull-to-refresh + 30s foreground interval, per-section stale marking on failed refresh, and full clear on session-subject change.
- [ ] Verify it: `/check verify dashboard and analytics`
- [x] Test it: `/test dashboard and analytics` (pure merge/ordering/conversion logic in `tests/home/dashboard.test.ts`, part of the 246-test logic suite; screen-level GA verify still owed)
- [x] Review it (fresh model): `/check review dashboard and analytics` (findings in `docs/reviews/2026-12-11-main-partial-completion.md`; verdict Blocked, 1 blocker in the live slice, 5 majors including dashboard realized P&L over held positions only; fresh subagent session, opus attempt failed for lack of credits, independence limited)
- [ ] Document it: `/document dashboard and analytics`

### 23. Settings and privacy · needs a decision · GA

Manage risk limits, providers, notification preferences, sessions, live authorization, app state, privacy controls, and destructive confirmations.

**Done when:** server validation governs risk and live mode changes and session removal invalidates a device.

- [ ] Design settings and privacy (spec): `/architect settings and privacy`

### 24. Push alerts · needs a decision

Register Expo push tokens, deliver Android trading and system alerts, handle invalid devices, and expose safe event and preference contracts for the separate Alerts inbox and preferences feature (#34).

**Done when:** event producers publish user safe alert records, registered devices receive eligible fills and risk pushes, invalid tokens are retired, and push payloads carry only validated internal destination keys. The mobile inbox and preference screens are tracked in feature #34.

- [ ] Design push alerts (spec): `/architect push alerts`

### 34. Alerts inbox and preferences · in-progress · GA

Build the authenticated alert inbox and account push preferences screens. Keep event history available when push is off, separate account preferences from device permission, and route notification taps through validated in app destinations.

**Done when:** signed in users can review and filter safe events, manage push categories, understand device permission, and reach related screens without exposing private alert data to signed out users.

**Spec**: [0013](../specs/0013-alerts-and-notification-preferences.md)

- [x] Design Alerts inbox and preferences (spec): `/architect Alerts inbox and preferences`
- [ ] Build it: `/develop Alerts inbox and preferences`
  - [ ] Add inbox and preference routes, Home and Settings entries, auth handoff, and clear load and error states (**AC-1**, **AC-2**, **AC-12**, **AC-14**).
  - [ ] Connect the private paginated inbox, category and unread filters, detail, read actions, Undo, and stale handling (**AC-3**, **AC-4**, **AC-5**, **AC-7**, **AC-12**).
  - [ ] Add account preference switches, defaults, explicit permission opt in, and Android channel states (**AC-8**, **AC-9**, **AC-10**).
  - [ ] Add Expo notification tap handling, validated routes, safe payloads, and account bound token lifecycle (**AC-6**, **AC-11**, **AC-13**).
- [ ] Verify it: `/check verify Alerts inbox and preferences`
- [ ] Test it: `/test Alerts inbox and preferences`
- [ ] Review it (fresh model): `/check review Alerts inbox and preferences`
- [ ] Document it: `/document Alerts inbox and preferences`

### 30. Settings appearance and About · in-progress · GA

Manage a local appearance preference, static API details, and a Tools used page with curated technologies and summarized production license types.

**Done when:** all four appearance modes persist locally and apply across the app, while About stays static and Tools used shows the curated tools and license types grouped with counts from the generated catalog.

**Spec**: [0005](../specs/0005-settings-appearance-and-about.md)

- [x] Design settings appearance and About (spec): `/architect settings appearance and About`
- [x] Build it: `/develop settings appearance and About`
  - [x] Persist and apply appearance modes across app surfaces, including loading and storage failures (**AC-1** to **AC-5**).
  - [x] Generate production license metadata and add the static About summary (**AC-6**, **AC-8**, **AC-9**).
  - [x] Add the Tools used screen with curated tool links and the grouped license summary (**AC-7**, **AC-10**).
- [ ] Verify it: `/check verify settings appearance and About`
- [x] Test it: `/test settings appearance and About` (appearance, license catalog, and tools logic in `tests/settings/` and `tests/about/`, part of the 175 test logic suite; screen level verify still owed)
- [ ] Review it (fresh model): `/check review settings appearance and About`
- [ ] Document it: `/document settings appearance and About`
