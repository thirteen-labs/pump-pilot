# Pump Pilot

An Android-first Solana trading cockpit built with Expo. This repository currently contains the always-dark mobile shell and a read-only market discovery pipeline: a background worker records new Pump.fun tokens in PostgreSQL, and read-only API routes expose them.

> Trading, portfolios, bot controls and authentication are **not** implemented yet. The corresponding screens intentionally show empty states rather than invented balances or prices.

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
| `EXPO_PUBLIC_API_URL` | client | native builds | — | Public origin the app calls for API data |

## API

| Route | Result |
|---|---|
| `GET /api/tokens?limit=<1-100>&cursor=<base64url>` | Paginated newest-first token page: `{ tokens, nextCursor }` |
| `GET /api/tokens/:mint` | A single token, or `404` when unknown |
| `GET /api/health/live` | Liveness — `200` while the Node process is running |
| `GET /api/health/ready` | Readiness — `200` when PostgreSQL is reachable, otherwise `503` |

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
npm run db:migrate   # apply drizzle/0001_market_discovery.sql
npm run server:build # expo export --platform web
npm run server:start # run the Node server and market worker
```

## Project structure

```text
src/
  app/                 Routes and layouts only
    api/               File-based API routes
    (tabs)/            Five main tabs
  components/          Shared Obsidian UI components
  constants/           Theme tokens
  features/market/     Client-side API contracts and fetchers
  server/              Config, database, Solana RPC, event decoding and worker
drizzle/               SQL migration
scripts/               Migration and server bootstrap
tests/market/          Logic tests
docs/scope/            Living feature scope and progress
docs/specs/            Architecture and feature decisions
```

Keep non-route code outside `src/app/`.

## Status

Verified on 2026-12-07: lint, strict typecheck, 18 Vitest tests, `expo-doctor` (20/20), server export, and a live server smoke test all pass. No on-device Android verification or database-backed end-to-end run has been done yet. See [docs/scope/index.md](docs/scope/index.md) for feature status and [docs/specs/](docs/specs/) for the decisions behind the current architecture.
