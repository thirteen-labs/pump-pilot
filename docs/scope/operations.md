# Operations epic

## Delivery and operations

### 25. Observability and recovery · in-progress · GA

Add structured logs, error reporting, worker and queue metrics, database and Redis health, alerts, backup, and restore procedures.

**Done when:** a failed order or worker is traceable, health is visible, and restore or restart behavior is tested.

- [ ] Design observability and recovery (spec): `/architect observability and recovery`
- [x] Worker heartbeat: the market worker stamps its checkpoint row on every successful poll, and the status probe reports it `operational`/`degraded` by heartbeat age (spec [0016](../specs/0016-bonding-curve-pricing.md) AC-6). Health is visible via the Status Center (#32); alerts, backup, and restore tests remain open.
- [x] Structured JSON logs for worker events (poll complete/failed, and token risk capture failures since spec [0019](../specs/0019-token-risk-capture.md)) via `src/server/logging.ts` safe error text. Error reporting, queue metrics, and backup/restore procedures remain open.

### 26. Android build and distribution · in-progress

Configure app signing, Android builds, EAS profiles, OTA channels, native module boundaries, and rollback.

**Done when:** an emulator build and sideloaded APK work without Google Play, production builds can be signed later, and OTA rollback is tested within free Expo limits.

- [ ] Design Android distribution (spec): `/architect Android build and distribution`
- [x] EAS profiles + Android package (2026-12-11): `eas.json` development (dev client, internal), preview (internal APK for sideloading), production (autoIncrement); `android.package` set in `app.json` to `com.pumppilot.app`. `eas-cli config --platform android --profile preview` resolves cleanly with EAS-managed (remote) credentials. Signing happens on EAS servers; no local keystore exists. OTA channels and rollback testing remain open, as does the first real device build.

### 27. Controlled live release · needs a decision · GA

Deploy the system, run security and replay tests, enable live mode for one controlled account, observe, and expand access gradually.

**Done when:** no critical security finding remains, emergency stop and reconciliation work, and monitoring supports rollback. Cloud deployment and any store release remain optional and outside the $0 development phase.

- [ ] Design controlled live release (spec): `/architect controlled live release`
