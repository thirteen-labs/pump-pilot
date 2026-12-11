# Recommendations execution — 2026-12-11

Follow-up to `work/progress-2026-12-11-sequence.md` (~37%). Executes its
recommended next steps 1, 2, and 4. Step 3 (GA screen-level verify/review
for #6/#30/#32/#33) remains open — it needs an app/device drive-through,
not a code change. All changes are uncommitted in the working tree
(HEAD still `1efb684`).

## 1. Spec 0018 steps 1–3 built: server paper trading (#14)

- Migration `drizzle/0005_paper_trading.sql`: `portfolios` (unique
  owner+mode, paper rows have no wallet), `paper_orders` (unique
  portfolio+idempotency_key, exactly-one-requested-amount check),
  `portfolio_ledger_entries` (unique portfolio+source_kind+source_key+
  entry_index, signed exact-integer text amounts, `SOL` sentinel mint
  for cash legs). Drizzle tables in `src/server/database/schema.ts`.
- Shared contracts `src/features/portfolio/contracts.ts`: order/cash
  requests (u64-capped atomic strings, idempotency key 8–128 chars) and
  responses that always state `swapFeeLamports: '0'` /
  `feeModel: 'zero-swap-fee-v1'`.
- Pure derivation `src/server/paper/ledger.ts`: cash + FIFO positions
  from ledger entries only (buy basis = gross + fee, partial-lot basis
  floored), SHA-256 fill/cash fingerprints. Proven equal to the device
  engine (`src/features/portfolio/paper-ledger.ts`) on identical fills
  in `tests/paper/server-ledger.test.ts`, order-independent.
- Service `src/server/paper/service.ts`: lazy paper portfolio per user;
  idempotency checked before pricing (identical retry → original fill,
  different values → `409 PAPER_ORDER_CONFLICT`); fills priced from the
  shared spot read (`src/server/market/spot-price.ts`, extracted from
  the price route so both price identically); graduated/unpriceable →
  explicit 422; insufficient cash/position → 422 with nothing written;
  order + both ledger entries in one transaction under a portfolio row
  lock; ledger-only cash deposit/withdraw.
- Routes `src/app/api/paper/{account,orders,cash}+api.ts`: auth-gated
  via `requireSession`, shared per-caller rate limiter, house error
  envelope (`src/server/paper/http.ts`). First fill 201, duplicate 200.
- Verified live: `npm run server:build` + `npm run server:start` +
  14-check HTTP smoke (`work/smoke-paper.ts`, throwaway local user,
  cleaned up after): 401 unauthenticated, empty account, deposit +
  retry + 409 conflict, spot-priced buy + retry + 409, insufficient-cash
  422, half-position sell, oversell 422, derived account, order history,
  bad-cursor 400.

## 2. Holder concentration captured (#9, spec 0019 follow-up)

- On-chain probe first (`work/probe-holder-vault.ts`): Pump.fun mints
  are Token-2022; each bonding curve's vault is its Token-2022 ATA and
  the derived address appeared in `getTokenLargestAccounts` for 5/5
  sampled tokens. Vault balance ≠ curve `realTokenReserves`, so
  exclusion is by address only, never amount.
- Generalized `findProgramAddress` in `src/server/market/pump-pda.ts`;
  `deriveAssociatedTokenAddress` + token-program constants; pinned
  verified ATA vector in tests.
- Capture: `parseHolderConcentration` (bps floored, clamped 10000,
  malformed → null) + `bondingCurveVaultAddresses` (Token-2022 and
  classic ATAs) in `risk-capture.ts`; `getTokenLargestAccounts` /
  `getHolderConcentration` in `solana-rpc.ts`. Worker enriches
  tolerantly (`token.holders_capture_failed` log; never blocks
  ingestion or risk fields). Migration `0006_token_holders.sql`;
  legacy rows backfilled 8/8 via extended
  `npm run db:backfill-token-risk` (dry-run verified first).
- Token detail signal (`scoring.ts`): largest non-vault holder share at
  capture time, caution above 50%; uncaptured rows stay unknown. Wording
  names the 20-account RPC cap — no holder count is claimed; true
  counts still need an indexer decision.

## 3. Docker Compose + EAS (#1, #26)

- `docker-compose.yml`: local Postgres 16 only (healthcheck, named
  volume); host still runs server/app via npm. Docker CLI absent on
  this machine, so the file is validated by shape only — first
  `docker compose up` is still unproven.
- `eas.json`: development (dev client, internal), preview (internal
  APK), production (autoIncrement). `android.package` set to
  `com.pumppilot.app` in `app.json`. `eas-cli config --platform android
  --profile preview` resolves cleanly (EAS-managed credentials). No
  device build or OTA rollback has been run yet.

## Verification (final run, 2026-12-11)

- `npm run test:logic` — 26 files, 194/194 pass
- `npx tsc --noEmit` — clean
- `npm run lint` — clean
- `npx expo-doctor` — 20/20
- `npm run server:build` — clean (exports `/api/paper/*` routes)
- Live evidence: 14-check paper HTTP smoke; holder backfill 8/8;
  migrations 0004–0006 applied locally

## Docs synced

Scope #1/#9/#14/#15/#26/#33 evidence + index statuses (#14, #26 →
in-progress), epic rollups; spec 0018 build steps 1–3 ticked; spec 0019
holder follow-up ticked with probe evidence; README paper routes,
Compose option, backfill command, and current test count.

## Updated progress estimate

~40% overall (1350/3400; same equal-weight method as the audit, #35
excluded from the denominator for comparability): #1 65→75, #3 40→45,
#9 70→75, #14 20→55, #15 50→65, #26 20→35, #33 65→70.
Epics: Foundation 75%, Market 53%, Trading 19%, Product 26%,
Operations 23%, Deferred 0%. Slice 2 (paper loop) ~30% → ~50%:
server loop proven end-to-end over HTTP, mobile screens still on the
on-device path. Slice 3 still ~0%.

## Next recommended steps

1. Wire signed-in mobile screens to the server endpoints: paper-preview
   confirm → `POST /api/paper/orders`, portfolio tab → `GET
   /api/paper/account` + orders, deposits → `POST /api/paper/cash`
   (spec 0018 final step; completes #15/#33 server side, unblocks #32
   Activity feed and #22 dashboard data).
2. GA screen-level `/check verify` + fresh-model `/check review` for
   #6/#30/#32/#33 on a development build or web export — still honestly
   open, needs a device/emulator drive-through.
3. First real `eas build --profile preview` on a device + `docker
   compose up -d db` on a machine with Docker, to close #1/#26 honestly.
4. Indexer decision for true holder counts, then weighted score + hard
   rejection rules (#9 remainder).
5. Commit the accumulated working tree (two sessions of uncommitted
   work at HEAD `1efb684`).
