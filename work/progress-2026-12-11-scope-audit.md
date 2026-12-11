# Scope audit — 2026-12-11

Codebase compared against `docs/scope/index.md` (features A + 1–34, #29 dropped).
Scores are code-evidence based, not scope-checkbox based. Denominator: 34 items
(A, 1–28, 30–34). #29 Team workspaces excluded (dropped).

**Overall progress: ~36%** (1235 / 3400 points, equal weight per feature)

| Epic | Items | Score |
|---|---|---|
| Foundation (A,1–6,31,32) | 9 | 72% |
| Market (7–11) | 5 | 49% |
| Trading (12–21,33) | 11 | 14% |
| Product (22,23,24,30,34) | 5 | 26% |
| Operations (25–27) | 3 | 18% |
| Deferred (#28) | 1 | 0% |

Tracer-bullet slices: Slice 1 Discover/inspect ~80% of its redefined read-only
scope; Slice 2 paper loop ~30% (on-device only, no server ledger); Slice 3
automation/live ~0% (spot-quote slice only).

## Per-feature

| # | Feature | % | Evidence |
|---|---|---|---|
| A | Expo foundation | 100 | SDK 58 single npm project, runnable |
| 1 | Workspace/build | 65 | App+API+worker start (`scripts/serve.ts`); no Docker Compose, no `eas.json`; GA steps unchecked |
| 2 | Coding standards/tooling | 80 | Root + nested AGENTS.md, eslint, tsconfig, `test:logic` (scope still says "planned" — stale) |
| 3 | Core data model | 35 | Schema: tokens/events/users/auth/checkpoints only; no devices-as-entities, wallets, strategies, orders, positions, trades, risk, audit |
| 4 | API foundation | 75 | Intent met via Expo Router routes + Node server (spec 0003), NOT planned Fastify; 18 routes, Zod, auth guard, rate limit |
| 5 | Auth service | 85 | 12 routes, scrypt, rotating refresh + reuse detection, migration 0003, tests; real mailer still dev-outbox only |
| 6 | Mobile shell | 70 | 5 tabs, Obsidian/Inter, route shells done; Android a11y validation + GA steps open |
| 7 | Market discovery worker | 100 | Checkpointed polling, PK dedupe, backfill cap/skip, heartbeat (`src/server/market/worker.ts`) |
| 8 | Token scanner | 90 | Built + verified + tested; fresh-model review outstanding |
| 9 | Token detail & scoring | 55 | Signals breakdown, spot price, Graduated state, creator history; no weighted score/hard rejections, holders/authority not captured |
| 10 | Wallet tracking | 0 | No code (creator count under #9 is not wallet tracking) |
| 11 | Realtime updates | 0 | No WebSocket; polling intervals only |
| 12 | Strategy configuration | 0 | AI Bot tab is placeholder: "Bot controls are not available yet" |
| 13 | Strategy state machine | 0 | No code |
| 14 | Paper trading (server) | 20 | Server design owed; on-device slice delivered under #15/#33 |
| 15 | Portfolio & accounting | 50 | On-device wallet + FIFO ledger + idempotent fills + realized P&L done; server ledger/routes/worker 0, live lots 0 |
| 16 | Risk engine | 0 | No code |
| 17 | Emergency stop | 0 | Dashboard placeholder string only |
| 18 | Copy trading | 0 | No code |
| 19 | Sniper engine | 0 | No code |
| 20 | PumpSwap routing | 20 | Bonding-curve spot quote slice only; no pools/fees/slippage/routes |
| 21 | Signer & live execution | 0 | No code (by design, blocked) |
| 22 | Dashboard & analytics | 30 | Layout/skeleton/unavailable states; all data `HOME_DASHBOARD_UNAVAILABLE`, no aggregate API |
| 23 | Settings & privacy | 15 | Appearance (#30) + account/session rows only; no server-governed risk/live settings |
| 24 | Push alerts | 0 | No `expo-notifications`, no token registration (settings rows are labels only) |
| 25 | Observability & recovery | 35 | Structured JSON logs, health probes, worker heartbeat; no error reporting/metrics/backup/restore |
| 26 | Android build/distribution | 20 | `app.json` android + EAS projectId; no `eas.json`, no proven build/OTA rollback |
| 27 | Controlled live release | 0 | Blocked on all live features |
| 28 | Privacy & legal | 0 | Deferred, no code |
| 30 | Settings appearance & About | 85 | Built + tests (appearance/licenses/tools); verify/review/document open |
| 31 | Sign-in & session screens | 85 | Built + 44 tests + review (majors fixed in d1a55ed); verify/document + on-device tap-through open |
| 32 | Status center | 55 | Server+Network sections, probes, rate limiting done; Activity feed missing, stale "Authentication is not connected yet" copy |
| 33 | Paper order preview | 65 | On-device quote/60s expiry/buy-sell/idempotent confirm done; server-reported results missing |
| 34 | Alerts inbox & preferences | 0 | Spec 0013 only, no code |

## Verification run 2026-12-11

- `npm run test:logic` — 23 files, 168/168 tests pass
- `npx tsc --noEmit` — clean
- `npm run lint` — clean
- Git working tree clean at `1efb684`

## Scope-vs-code discrepancies

1. Index statuses stale: #2/#3/#4 "planned" but partially built; #15 "planned"
   but on-device slice built; #33/#15 notes say blocked on auth (#5), which
   shipped 2026-12-10.
2. Architecture deviated from plan: Fastify/Redis/BullMQ monorepo (work/plan.md)
   replaced by single-package Expo monolith, Postgres-only polling worker
   (spec 0003). No Docker Compose, no `eas.json`.
3. `src/app/status.tsx` Activity card copy claims auth is not connected — outdated.
4. AI Bot tab (spec 0009) is placeholder-only and has no scope-index entry.
5. GA workflow (verify/review/document) lags builds: only #8 verified+tested,
   only #31 reviewed. #30/#6/#32/#33 built without recorded verify steps.

## Recommended next sequence

1. Sync scope statuses/checkboxes with code reality (this audit as the source).
2. Design server paper trading (#14) — unblocks #15 server ledger, #33
   authoritative results, #32 Activity feed, #22 dashboard data.
3. Capture holder counts + authority state in worker — completes #9 scoring,
   prerequisite for #19 sniper checks.
4. Run GA verify/review/document backlog for #30, #6, #32, #33.
5. Fix stale Status Activity copy; decide AI Bot tab (#?) scope entry.
