# Sequence execution — 2026-12-11

Follow-up to `work/progress-2026-12-11-scope-audit.md` (36%). All five steps executed.

## 1. Scope synced to code reality

- `docs/scope/index.md`: #2, #3, #4, #15 planned → in-progress; epic rollups corrected (Foundation 1 existing + 9 in-progress; Trading 2 in-progress + 9 planned).
- `foundation.md`: #1 deviation note (single-package monolith supersedes monorepo; Docker Compose/eas.json missing; expo-doctor 20/20); #2 audit ticked; #3 partial-schema evidence bullet; #4 Fastify wording superseded by spec 0003; #31 suite count 175.
- `market.md` #9, `trading.md` #14/#15/#33, `operations.md` #25: evidence notes per below.
- Spec status lines reconciled: 0006, 0009, 0018 → In Progress.

## 2. Server paper trading designed (#14)

New spec `docs/specs/0018-server-paper-trading.md`: lazy per-user Paper portfolio on spec 0006 Option 2, idempotency-key orders priced from fresh bonding-curve reserves (spec 0016), fill + ledger entries in one transaction, device-ledger-identical FIFO, zero swap fee stated for v1 (real fees stay #20), live routes fail closed. Build steps sequenced in the spec; not yet built.

## 3. Worker mint risk capture built (#9)

Spec `docs/specs/0019-token-risk-capture.md` (rationale for holder deferral included).

- Migration `0004_token_risk_capture.sql` applied locally; schema + shared contract carry `mintAuthority`, `freezeAuthority`, `supplyAtomic`, `riskCapturedAt` (null authority + capturedAt set = revoked; null capturedAt = not captured).
- Worker enriches each created token via new `getTokenRiskData` RPC method; capture failure never blocks ingestion (structured log, AC2). Pure parser in `src/server/market/risk-capture.ts`.
- `npm run db:backfill-token-risk`: dry-run 8 pending/8 captured, real run updated 8/8.
- Token detail signals: mint/freeze authority present-or-caution from real data; holders + liquidity remain unknown with blockers named on screen. Holder counts deferred honestly: standard RPC largest-accounts lists the bonding-curve vault first (concentration would mislead), true counts need an indexer decision.
- Tests: +7 (risk-capture parser 3, worker enrichment/tolerance 2, scoring authorities 1, RPC client 1). Suite 168 → 175, all pass; tsc and lint clean.

## 4. GA verify backlog — evidence run, honest gaps remain

- Run today: `test:logic` 175/175, `tsc --noEmit` clean, `expo lint` clean, `expo-doctor` 20/20.
- Ticked from evidence: Test steps for #30 (appearance/about), #32 (probes), #33 (wallet/ledger logic).
- Still honestly open: screen-level `/check verify` for #6, #30, #32, #33 (needs app/device drive-through), fresh-model `/check review` for #6/#8/#30/#32/#33 (#31 already reviewed, majors fixed), `/document` passes. Listed here rather than ticked.

## 5. Stale copy fixed + AI Bot decided

- `src/app/status.tsx`: Activity card is now auth-aware via `useAuth().status` — signed out shows Sign in required with correct copy (no more "Authentication is not connected yet"), signed in shows No activity yet naming the missing server paper feed (spec 0018). No tokens touched, per auth client conventions.
- AI Bot tab enrolled as scope #35 (Foundation, in-progress): placeholder shell tracked honestly; cockpit sections blocked on #12/#13/#16/#17. Spec 0009 status reconciled to In Progress.

## Updated progress estimate

~37% overall (was 36%): #9 +15 (authority capture shipped, holders/score still open), #3 +5 (risk columns), #32 +5 (auth-aware Activity placeholder). Statuses for #2/#4/#15 corrected with no score change (already credited in the audit).

## Next recommended steps

1. Build spec 0018 steps 1–3 (migration, ledger writer, paper routes) — unblocks #15 server, #33 authoritative results, #32 Activity, #22 data.
2. Holder concentration follow-up: verify bonding-curve vault token-account derivation on chain, then capture excluding the vault (spec 0019 follow-up).
3. GA screen-level verify/review pass for #6/#30/#32/#33 on a development build or web export.
4. Docker Compose + `eas.json` to close #1/#26 setup gaps.
