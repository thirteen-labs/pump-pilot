# work/agents.md — agent notes (2026-12-06)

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

## Status

- Project cleanup complete (Vite PWA / Tailwind / shadcn / `scripts/reset-project.js` / template `LICENSE` / `global.css` web fonts / `BottomTabInset`, demo screens/components/assets all removed).
- Reusable foundation kept: `src/constants/theme.ts`, `themed-text.tsx`, `themed-view.tsx`, `use-theme` hook, `hooks/*`.
- `use-color-scheme.web.ts` rewritten with `useSyncExternalStore` for React 19 lint rule.
- ESLint enabled via `eslint`, `eslint-config-expo`, `eslint.config.js`.
- Removed Expo demo screens/components/assets; no `apps/web` folder.
- Backend (Fastify, PostgreSQL, Redis, Solana RPC, BullMQ, drizzle-orm, etc.) untouched.
- Bottom tab bar upgraded to a floating, fully rounded glass pill with icons only (`src/app/(tabs)/_layout.tsx`); native iOS glass via `expo-glass-effect`, safe-area-aware spacing and a translucent fallback elsewhere.

## Decisions made

1. **Client** → Expo SDK 58 + React Native 0.88 + React 19.3, not Vite PWA.
2. **Routing** → Minimal `Stack` root layout (`src/app/_layout.tsx`), typed routes under `src/app/(auth)`, `(tabs)`, `token/[mint]`, `strategy/[id]`, `order/[id]`, `modal/`, `+not-found.tsx`, `+native-intent.tsx`.
3. **Styling** → `StyleSheet` + theme tokens from `constants/theme.ts`; no Tailwind/shadcn/ui.
4. **Delivery** → Expo Build (EAS) dev/preview/production builds; `eas.json` profiles dev/preview/production.
5. **Push** → `expo-notifications` + Expo Push Service, channel `trading` (high) + `system` (low); register devices via `POST /devices`.
6. **Device storage** → `expo-secure-store` (Android Keystore) with `requireAuthentication` on refresh tokens; optional biometric via `expo-local-authentication`.
7. **Charts** → `victory-native` (Skia) or `@shopify/react-native-skia`; never lightweight-charts DOM renderer.
8. **Environment vars** → Public values prefixed `EXPO_PUBLIC_*` embedded in JS bundle; secrets only in server/EAS env vars.
9. **Monorepo** → Keep the Expo app and package at the repository root. Use `apps/api/`, `workers/`, and `packages/` for the backend and shared workspaces.
10. **Live trading** → Disabled by default; explicit enable required at install time. Keep live mode off until risk controls & signing validated.
11. **Neon**: Treated as _backend-only_ data layer (pooler PgBouncer txn mode, direct URL for migrations). The mobile client talks to Fastify API, never to a database.
12. **Background sockets** → Foreground-only WebSocket ticket (`wss://.../ws/v1?ticket=...`); close on `AppState` inactive; reconnect with exponential backoff + jitter.
13. **Money** → Decimal strings / BigInt internally; no float math on balances/P&L.
14. **OTA** → New native module/permission requires new binary build (no update).

## Open / unresolved decisions

- **Android-only build**: Confirmed. Keep the Expo app at the repository root, including `src/app` and its root `package.json`. Add the API under `apps/api` and workers and shared packages in their own root workspaces.
- Provider roles: Pump.fun and PumpSwap are the initial market focus, using on chain data as the baseline because a supported public market data API is not verified. GMGN is an optional read only research data source, pending confirmation of zero cost access and terms. Axiom and Trojan are manual research references, not app integrations unless official developer APIs are later verified. Jupiter is optional routing support only. See `work/architecture.md`.
- Signer service URLs (`SIGNER_SERVICE_URL`, `SIGNER_SERVICE_TOKEN`) still TBD.
- Neon Postgres connection modes (pooler vs direct) confirmed above; verify PgBouncer txn-mode setup.
- Background WebSocket limits / max concurrent connections (background sockets die).
- Whether to adopt Neon as the primary data store vs managed Postgres/Redis.
- Emergency-stop confirmation modal UX and exact scope of "cancel pending strategies".
- Maestro E2E flows to be built on Android emulator/device with a dev build.

## Next steps (immediate)

1. Scaffold workspace configuration around the existing root Expo app without relocating it.
2. Add the API, workers, and shared package boundaries described in the workspace plan.
3. Run `npx expo install --fix` matching SDK 58; run `npx expo lint`, `npx tsc --noEmit`, `npx expo-doctor`.
4. Implement auth with SecureStore sessions (`sign-in.tsx`, `sign-up.tsx`).
5. Set up Fastify API server + REST + WebSocket tickets.
6. Wire TanStack Query + Zustand + Zod for server state/local UI.
7. Register push notification token (`POST /devices`) on sign-in.
8. Build token scanner screen (live feed, filters, score/confidence, quick paper-buy).
9. Create dashboard skeleton with mock data.

## Files created in work/

- `work/AGENTS.md` (rules)
- `work/rough-work.md` (1515-line full spec, 16 sections)
- `work/plan.md` (Expo-specific rewrite, ~1600 lines)
- `work/agents.md` (this file)
