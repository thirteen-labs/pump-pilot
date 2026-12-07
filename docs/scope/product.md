# Product epic

## Product surfaces

### 22. Dashboard and analytics · needs a decision · GA

Show paper or live mode, exposure, P&L, bot status, strategies, positions, signals, execution events, and emergency stop status.

**Done when:** every number reflects validated server state and stale, offline, paper, and live states are unmistakable.

- [ ] Design the dashboard (spec): `/architect dashboard and analytics`

### 23. Settings and privacy · needs a decision · GA

Manage risk limits, providers, notification preferences, sessions, live authorization, app state, privacy controls, and destructive confirmations.

**Done when:** server validation governs risk and live mode changes and session removal invalidates a device.

- [ ] Design settings and privacy (spec): `/architect settings and privacy`

### 24. Push alerts · needs a decision

Register Expo push tokens, deliver Android trading and system alerts, handle invalid devices, and route taps to relevant screens.

**Done when:** fills and risk events reach the in-app alert list or Android device and notification taps open the correct route.

- [ ] Design push alerts (spec): `/architect push alerts`

### 30. Settings appearance and About · in-progress · GA

Manage a local appearance preference, static API details, and searchable production dependency license information.

**Done when:** all four appearance modes persist locally and apply across the app, while About stays static and users can search the production license catalog with missing metadata clearly reported.

**Spec**: [0005](../specs/0005-settings-appearance-and-about.md)

- [x] Design settings appearance and About (spec): `/architect settings appearance and About`
- [x] Build it: `/develop settings appearance and About`
  - [x] Persist and apply appearance modes across app surfaces, including loading and storage failures (**AC-1** to **AC-5**).
  - [x] Generate production license metadata and add the static About summary (**AC-6**, **AC-8**, **AC-9**).
  - [x] Add the searchable license screen and external link behavior (**AC-7**, **AC-10**).
- [ ] Verify it: `/check verify settings appearance and About`
- [ ] Test it: `/test settings appearance and About`
- [ ] Review it (fresh model): `/check review settings appearance and About`
- [ ] Document it: `/document settings appearance and About`
