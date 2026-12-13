This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Stack

- **Language / Runtime**: TypeScript, Node (Expo Server adapter)
- **Framework**: Expo SDK 58, React Native, Expo Router (file based web screens and API routes)
- **Key dependencies**: PostgreSQL with Drizzle ORM, Solana RPC over HTTP and WebSocket, Zod contracts, TanStack Query
- **Package manager**: npm (single root project, no workspaces)

## Build approach

Tracer Bullet. Prove one real path through the mobile app, API, database, worker, and paper trading loop before expanding breadth. Source: `docs/scope/index.md`.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
npm run test:logic          # run the Vitest logic suites
npm run licenses:generate   # regenerate the license catalog (start scripts run it too)
npm run db:migrate          # apply the drizzle migrations (0001 discovery, 0002 bonding curve, 0003 auth, 0004 token risk, 0005 paper trading, 0006 token holders, 0007 live wallet, 0008 tracked wallets, 0009 live orders)
npm run db:backfill-bonding-curves # fill missing bonding curves from verified PDA derivation
npm run db:backfill-token-risk # fill missing token risk facts from mint accounts
npm run server:build        # export the web build consumed by the Node server
npm run server:start        # start the Node server and market worker
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
- Path alias `@/*` maps to `src/*`. App screens, components, hooks, and API handlers use it. Inside `src/features/` and `src/server/`, prefer relative imports so pure modules load under Vitest and tsx.
- All client HTTP goes through `src/services/data-api.ts`. No direct `fetch` in screens or features. Mutations use single attempt commands; only GET reads retry (offline or 503 `MARKET_UNAVAILABLE`). Exception: Mobile Wallet Adapter signing/transact goes through `@solana-mobile/mobile-wallet-adapter-protocol(-web3js)` directly, not `data-api.ts`.
- `src/server/**` is server only code. Only `src/app/api/**` handlers and `scripts/**` may import it. Shared contracts in `src/features/*/contracts.ts` may be imported by server code.
- Required env: server `DATABASE_URL` and `SOLANA_RPC_HTTP_URL`; native client `EXPO_PUBLIC_API_URL` (web uses same origin relative `/api`). Optional server vars: `AUTH_PUBLIC_BASE_URL`, `AUTH_DEV_OUTBOX_PATH`, `PORT`, `MARKET_POLL_INTERVAL_MS`, `LIVE_TRADING_ENABLED`, `LIVE_TRADING_EMERGENCY_STOP`.
- `src/features/about/licenses.generated.ts` is generated. Never hand edit it. Regenerate with `npm run licenses:generate` (start scripts run it too).

# New Additional Rules

1. Ask if anything is not clear enough
2. Keep secrets hidden, do not expose them.
3. You may confirm anything with documentation first before doing it.
4. Keep up with new updates, changes, improvements on tools.
5. Review code that you wrote twice before proceeding.
6. At session end always, report on what you did and its progress.
7. You may request or seek skills if you need them.
8. Always keep a progress record, so its easier for other Agents to track progress.
9. Always reuse code whenever possible such as components and such.
10. Don't over complicate code or things.
11. Remember you are a 10-year experienced software engineer, designer and developer.
12. Always put perfomance , reliability and simplicity first

## Agent skills

- [expo-overview](.agents/skills/expo-overview/): `expo/skills`, Expo SDK entry point and versioned guidance.
- [expo-project-structure](.agents/skills/expo-project-structure/): `expo/skills`, placement guidance for new Expo apps; do not restructure this existing app.
- [expo-data-fetching](.agents/skills/expo-data-fetching/): `expo/skills`, data requests, caching, offline support, and loading/error states.
- [add-expo-secure-store-keystore](.agents/skills/add-expo-secure-store-keystore/): `khadinakbarlabs/expo-mobile-app-builder`, expo-secure-store on Android Keystore for auth tokens and secrets (SDK 58 currency unconfirmed).
Declined: Expo MCP

## Context files

- [src/features/auth/AGENTS.md](src/features/auth/AGENTS.md) (auth client: session storage, refresh, route guard state)
- [src/server/AGENTS.md](src/server/AGENTS.md) (server only code: API services, market worker, env, rate limits)
- [src/features/portfolio/AGENTS.md](src/features/portfolio/AGENTS.md) (portfolio client: paper account, Live wallet tracking, assisted live trading)
