# Pump Pilot

An Android-first Solana trading cockpit built with Expo. The repository contains the mobile shell, a read-only market discovery pipeline (a background worker records new Pump.fun tokens in PostgreSQL and read-only API routes expose them), a public Status center, explainable token discovery signals, an on-device paper-trading account (wallet plus FIFO ledger), and self-hosted email-and-password authentication (service plus sign-in/session screens).

> Live trading and bot controls are **not** implemented yet. Authentication is implemented end to end (self-hosted service per spec 0017, screens per spec 0010, rotating refresh tokens in SecureStore), but email is delivered through a local dev outbox until a real mail provider is configured. Paper funds never move real SOL: a server-side paper account exists behind auth (spec 0018 routes, ledger-derived balances) and the mobile screens use it whenever a user is signed in (orders, cash, positions, and Status activity); signed-out use keeps the on-device paper account. Paper quotes execute locally at a live bonding-curve spot estimate with zero swap fee (stated in the UI) when the token's curve is recorded, and show an explicit unavailable state otherwise — prices are never invented. Screens show empty or unavailable states instead of fabricated balances or prices.

## Stack

- Expo SDK 58 / React Native 0.88 / React 19 / TypeScript (strict)
- Expo Router with typed routes for mobile screens, web screens and API routes
- Expo Server Node adapter: one persistent process serves web, API routes and the Solana polling worker
- PostgreSQL with Drizzle ORM; Zod schemas shared between server and client
- Solana HTTP RPC as the only external data source
- Vitest, ESLint and `tsc` for checks

## Architecture

```text
Native app (Expo Go / dev build) ──HTTPS──> Node server
Web app (server rendered) ────────────────> same Node server
                                              ├─ API routes: src/app/api/
                                              ├─ market worker: src/server/market/
                                              └─ PostgreSQL
```

The native app never connects to PostgreSQL or Solana RPC. It reads only the public server origin configured with `EXPO_PUBLIC_API_URL`. On web, API calls use relative URLs when that variable is unset.

Server secrets (`DATABASE_URL`, `SOLANA_RPC_HTTP_URL`) must stay on the server. Never prefix them with `EXPO_PUBLIC_`.

## Get started

Requirements: Node 22.13+, 24.3+ or 26+ (per `expo-server` engines), npm and a local PostgreSQL database.

```bash
npm install
cp .env.example .env     # fill in DATABASE_URL and SOLANA_RPC_HTTP_URL
npm run db:migrate
```

No local PostgreSQL? `docker compose up -d db` starts one matching `.env.example` (`postgresql://pump_pilot:pump_pilot@localhost:5432/pump_pilot`); point `DATABASE_URL` at it, then migrate as above.

Run the server and the app in two terminals:

```bash
# terminal 1 — build once, then start the server + worker
npm run server:build
npm run server:start

# terminal 2 — Expo dev server
npx expo start
# or: npm run android
```

Re-run `npm run server:build` after changing web screens or API routes; `server:start` serves the exported build in `dist/server`.

For native builds, set `EXPO_PUBLIC_API_URL` to a reachable HTTPS origin of this server. Plain HTTP is allowed only for local development hosts (`localhost`, `127.0.0.1`, `10.0.2.2` for the Android emulator, and `::1`).

## Environment

| Variable | Used by | Required | Default | Purpose |
|---|---|---|---|---|
| `DATABASE_URL` | server | yes | — | PostgreSQL connection string (`postgres:` / `postgresql:`) |
| `SOLANA_RPC_HTTP_URL` | server | yes | — | Solana RPC endpoint (HTTPS outside local development) |
| `PORT` | server | no | `3000` | HTTP listen port |
| `MARKET_POLL_INTERVAL_MS` | server | no | `5000` | Worker poll interval (1,000–60,000 ms) |
| `LIVE_TRADING_ENABLED` | server | no | `false` | Set to `true` to enable the assisted live order route (off by default). |
| `LIVE_TRADING_EMERGENCY_STOP` | server | no | `false` | Set to `true` to block all live order requests. |
| `EXPO_PUBLIC_API_URL` | client | native builds | — | Public origin the app calls for API data |

## API

| Route | Result |
|---|---|
| `GET /api/tokens?limit=<1-100>&cursor=<base64url>` | Paginated newest-first token page: `{ tokens, nextCursor }` |
| `GET /api/tokens?creator=<address>&limit=<1-100>` | A creator's newest discovered tokens plus exact `totalCount` (creator history over the discovered set) |
| `GET /api/tokens/:mint` | A single token (including its bonding-curve account when recorded), or `404` when unknown |
| `GET /api/tokens/:mint/price` | Live spot estimate from the token's bonding-curve reserves (`status: 'fresh'`, `'completed'` after graduation, or `'unavailable'` with nulls); `503` when the RPC check itself fails; rate limited per caller |
| `GET /api/paper/account` · `GET /api/paper/orders?limit=&cursor=` | Bearer-authenticated server paper account (spec 0018): cash balance and FIFO positions derived from the immutable ledger, plus paginated order history |
| `POST /api/paper/orders` | Idempotent paper buy (exact lamports) or sell (exact token atomic) priced from the live bonding-curve spot read; one transaction writes order + ledger entries; retries return the original fill, key reuse with different values is `409`, graduated/unpriceable/insufficient funds are explicit `422`s; zero swap fee stated in v1 |
| `POST /api/paper/cash` | Idempotent paper deposit/withdrawal of exact lamports against the ledger; withdrawals cannot go negative |
| `POST /api/auth/register` | Create account + email a 6-digit verification code (`201` challenge; generic accepted shape when the email already has an account) |
| `POST /api/auth/verify-email` · `POST /api/auth/resend-verification` | Exchange code for a session; resend respecting the cooldown |
| `POST /api/auth/sign-in` | Session tokens, a verification challenge for unverified accounts, or a generic `401` |
| `POST /api/auth/refresh` | Rotate a refresh token (presenting an already-rotated token revokes the session) |
| `POST /api/auth/sign-out` · `GET /api/auth/sessions` · `DELETE /api/auth/sessions/:id` · `POST /api/auth/sessions/revoke-others` | Bearer-authenticated session management |
| `POST /api/auth/password-reset/request` · `/consume` · `/complete` | Generic-`200` request, single-use token check, completion (revokes all sessions) |
| `GET /api/health/live` | Liveness — `200` while the Node process is running |
| `GET /api/health/ready` | Readiness — `200` when PostgreSQL is reachable, otherwise `503` |
| `GET /api/health/status` | Public aggregate status — per-component `operational`/`degraded`/`unavailable`/`unknown` for API, database, market worker and Solana RPC, each with a check time; always `200`, rate limited per caller (`429` when exceeded) |

Validation failures return `{ error: { code, message } }` with HTTP `400` (bad query, cursor or mint), `404` (unknown token) or `503` (data layer unavailable).

## Scripts

```bash
npm start            # Expo dev server
npm run android      # Expo dev server on Android
npm run ios          # Expo dev server on iOS
npm run web          # Expo dev server on web
npm run lint         # ESLint
npx tsc --noEmit     # strict typecheck
npm run test:logic   # Vitest logic suites
npx expo-doctor      # dependency/config check
npm run db:migrate   # apply the ordered drizzle/ migrations (0001 discovery → 0006 token holders)
npm run db:backfill-bonding-curves -- --dry-run  # backfill pre-0002 rows with PDA-derived, RPC-verified bonding curves
npm run db:backfill-token-risk -- --dry-run  # backfill mint authorities/supply (0004) and vault-excluded holder concentration (0006)
npm run server:build # expo export --platform web
npm run server:start # run the Node server and market worker
```

## Project structure

```text
src/
  app/                 Routes and layouts only
    api/               File-based API routes
    (tabs)/            Five main tabs
    (auth)/            Sign in, create account, verify email, recover, reset screens
  components/          Shared Obsidian UI components
  constants/           Theme tokens
  features/market/     Client-side API contracts, fetchers, discovery signals and spot-price quotes
  features/portfolio/  On-device paper wallet, FIFO ledger, account hook, and shared server-paper contracts
  features/status/     Public status contracts and fetcher
  features/auth/       Auth client, SecureStore session storage, auth provider and route guards
  server/              Config, database, Solana RPC, event decoding, worker, status probes, auth service and paper-trading service
drizzle/               SQL migration
scripts/               Migration and server bootstrap
tests/                 Logic tests (market, portfolio, status, auth)
docs/scope/            Living feature scope and progress
docs/specs/            Architecture and feature decisions
```

Keep non-route code outside `src/app/`.

## Status

Verified on 2026-12-10: lint, strict typecheck, 148 Vitest tests (22 files), `expo-doctor` (20/20), server export (18 API routes), and live worker → PostgreSQL → API runs against the local database all pass — including spot-price, creator-history, status-heartbeat, price rate-limit, bonding-curve backfill, full auth-flow smoke checks (register → verify → sign-in → refresh rotation/reuse → session revocation → password reset), and a client-layer smoke (`work/smoke-auth-client.ts`) exercising the real screen data path. The Status center (`/status`, linked from Settings), token discovery signals with spot price and creator history on token detail, the on-device paper wallet/ledger with spot-estimate execution, and authentication end to end (spec 0017 service: email + password, verified email, rotating refresh sessions, password reset, local dev mail via `AUTH_DEV_OUTBOX_PATH`; #31 screens: sign in, create account, verify email, recover/reset, guarded `/sessions`, tokens in SecureStore) shipped this session. Verified on 2026-12-11: 204 Vitest tests (27 files), lint, strict typecheck, `expo-doctor` 20/20, and live runs including the server paper-trading HTTP smoke (14 checks), holder-concentration capture with on-chain-verified vault exclusion, 8/8 risk/holder backfills, and the signed-in paper client wiring driven live in the web build (UI sign-in → server deposit → spot-priced buy → server-derived Portfolio/Status activity). The production Node server now also serves the exported web client assets (`dist/client`) so the web build boots from the same origin. Remaining for auth: a real email provider + public app-link host, `/check verify` for #31, and on-device Android verification (SecureStore needs a development build). No on-device Android verification has been done yet. See [docs/scope/index.md](docs/scope/index.md) for feature status, [work/progress-2026-12-10.md](work/progress-2026-12-10.md) for the session-by-session record, and [docs/specs/](docs/specs/) for the decisions behind the current architecture.
