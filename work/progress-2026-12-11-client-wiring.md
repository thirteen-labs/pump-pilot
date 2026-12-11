# Client wiring execution — 2026-12-11

Follow-up to `work/progress-2026-12-11-recommendations.md` (~40%,
1350/3400). Executes its recommended step 1: wire signed-in mobile
screens to the server paper endpoints (spec 0018 final step,
features #15/#33, unblocks #32 Activity). Heads-up: HEAD is `f3a82e1`
(the verify-then-commit round landed); this round's changes were
pending commit at time of writing — see git log.

## 1. Typed server paper client (`src/features/portfolio/server-client.ts`)

- Pure module (relative imports only, Vitest-loadable like the auth
  client): `fetchServerPaperAccount`, `fetchServerPaperOrders`
  (limit/cursor), `createServerPaperOrder`, `moveServerPaperCash`,
  all bearer-token calls via `requestJson`/`requestJsonCommand`
  (mutations single-attempt; the screens own retries).
- `createPaperIdempotencyKey` (schema-validated) and
  `PaperCashKeyStore`: one key per exact (direction, amount) intent;
  retry reuses the key (server answers duplicate), changed intent or
  confirmed success rotates/clears it.
- `paperApiErrorMessage`: session-end / rate-limit / offline mapping
  to existing auth copy helpers; domain 4xx server messages pass
  through; 503 price/paper unavailable and 5xx collapse to safe
  generic lines. `shortMintLabel` shared by Portfolio + Status.

## 2. Auth-aware hook (`src/features/portfolio/use-server-paper.ts`)

- `useServerPaperAccount({ fetchOrders })`: screens never touch
  tokens. Reads go through `useAuth().getAccessToken()` (refresh-
  aware, same pattern as the sessions screen); definitive server
  session rejection expires the local session; soft offline refresh
  failure surfaces as a load error, not expiry.
- Query keys include the session id (root layout already clears the
  query cache on sign-out); confirmed mutations invalidate
  account + orders so balances refresh from the ledger-derived read.
- Signed-out: hook stays disabled; screens keep the on-device path.

## 3. Screens wired

- `paper-preview.tsx`: signed-in confirm posts the quoted intent with
  its per-quote idempotency key, shows the server fill (actual spot
  execution, zero fee stated, `duplicate` noted), keeps the quote on
  failure for safe retry, and blocks quoting while the server account
  is loading/unavailable. Stale "on this device only" / "Sign-in is
  not connected yet" copy replaced with mode-accurate text.
- `(tabs)/portfolio.tsx`: signed-in Paper mode shows Server paper
  wallet (shared `PaperWalletCard` with a caption prop), server
  positions, and server order history as Activity — each with
  loading/error/empty states and retry (stale balance kept visible on
  refetch error). Deposits/withdrawals go through
  `POST /api/paper/cash` with the key store above.
- `status.tsx` (#32): signed-in Activity reads the latest server
  orders (5 rows) with the same explicit states; placeholder copy no
  longer claims paper trading is unconnected.

## 4. Production web boot fix (`scripts/serve.ts`)

Live verification found a pre-existing blocker: the Expo adapter
serves HTML/API from `dist/server` but never the exported client
assets, so `npm run server:start` on the production build returned
404 for every JS/font chunk and the web app hung on its splash.
Added a minimal static handler for `dist/client` (GET/HEAD only,
path-traversal guarded, correct content types, immutable caching for
hashed `_expo/static` + `assets` files; API/page routes still fall
through to the adapter). Verified: entry/common chunks, fonts, and
favicon return 200 with proper types; `/../package.json` traversal
returns 404. Note: the server must run the built export
(`npm run server:build` first); `NODE_ENV=production` is not required
for static serving but remains the adapter's production switch.

## Verification (2026-12-11)

- `npm run test:logic` — 27 files, 204/204 pass (10 new in
  `tests/paper/server-client.test.ts`)
- `npx tsc --noEmit` — clean; `npm run lint` — clean
- `npm run server:build` — clean
- Live browser drive-through (web build, real sign-in UI, throwaway
  local user cleaned up after):
  - Signed-out Portfolio still renders the on-device wallet.
  - Signed-in Portfolio: server wallet 0 SOL → UI deposit 1 SOL →
    balance refreshed to 1 SOL from the server.
  - Paper preview (in-app navigation from Discover → token → Preview):
    server mode copy, available 1 SOL; quote review with server-model
    copy; expired-quote rejection observed at the 60s TTL; re-quote +
    confirm → "Paper buy confirmed … Executed at the live spot price
    with a zero swap fee", balance 0.95 SOL, position recorded.
  - Portfolio positions/activity and Status Activity both show the
    server fill. Zero console errors throughout.
  - Caveat: a full-page reload loses the web session (web auth is
    memory-only by design), so preview verification used in-app
    navigation — native persistence needs a development build.

## Docs synced

Spec 0018 follow-up ticked with evidence; scope #14/#15/#33
(trading) and #32 (foundation) updated; README paper status + test
count (204/27) + web static serving note.

## Updated progress estimate

~41% overall (1380/3400, same equal-weight method, #35 still
excluded from the denominator): #15 65→80, #33 70→80, #32 +5 for the
server order-history Activity slice. Slice 2 (paper loop) ~50% →
~65%: server + signed-in client loop proven end-to-end over real UI;
remaining are formal GA verify/review on a native/dev build, real
fees/slippage (#20), partial fills, and cash-history in Activity
(orders-only today — no cash-history endpoint yet).

## Next recommended steps

1. GA `/check verify` + fresh-model `/check review` for #6/#30/#32/#33
   on a development build or web export (web drive-through above is
   evidence, not the formal GA pass; native SecureStore/persistence
   still unproven).
2. First real `eas build --profile preview` on a device +
   `docker compose up -d db` where Docker exists, to close #1/#26.
3. Cash-history read for signed-in Activity (extend
   `GET /api/paper/orders` or add ledger activity) so deposits appear
   alongside fills (#15/#32 polish).
4. Indexer decision for true holder counts (#9 remainder); strategies
   #12/#13 design remains the Slice 3 gate.
