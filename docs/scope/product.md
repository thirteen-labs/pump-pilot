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
