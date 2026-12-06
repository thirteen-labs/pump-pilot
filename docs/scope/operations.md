# Operations epic

## Delivery and operations

### 25. Observability and recovery · needs a decision · GA

Add structured logs, error reporting, worker and queue metrics, database and Redis health, alerts, backup, and restore procedures.

**Done when:** a failed order or worker is traceable, health is visible, and restore or restart behavior is tested.

- [ ] Design observability and recovery (spec): `/architect observability and recovery`

### 26. Android build and distribution · needs a decision

Configure app signing, Android builds, EAS profiles, OTA channels, native module boundaries, and rollback.

**Done when:** an emulator build and sideloaded APK work without Google Play, production builds can be signed later, and OTA rollback is tested within free Expo limits.

- [ ] Design Android distribution (spec): `/architect Android build and distribution`

### 27. Controlled live release · needs a decision · GA

Deploy the system, run security and replay tests, enable live mode for one controlled account, observe, and expand access gradually.

**Done when:** no critical security finding remains, emergency stop and reconciliation work, and monitoring supports rollback. Cloud deployment and any store release remain optional and outside the $0 development phase.

- [ ] Design controlled live release (spec): `/architect controlled live release`
