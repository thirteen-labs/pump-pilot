# work/agents.md — agent notes (2026-12-06)

## Status
- Project cleanup complete (Vite PWA / Tailwind / shadcn / `scripts/reset-project.js` / template `LICENSE` / `global.css` web fonts / `BottomTabInset`, demo screens/components/assets all removed).
- Reusable foundation kept: `src/constants/theme.ts`, `themed-text.tsx`, `themed-view.tsx`, `use-theme` hook, `hooks/*`.
- `use-color-scheme.web.ts` rewritten with `useSyncExternalStore` for React 19 lint rule.
- ESLint enabled via `eslint`, `eslint-config-expo`, `eslint.config.js`.
- Removed Expo demo screens/components/assets; no `apps/web` folder.
- Backend (Fastify, PostgreSQL, Redis, Solana RPC, BullMQ, drizzle-orm, etc.) untouched.

## Decisions made
1. **Client** → Expo SDK 58 + React Native 0.88 + React 19.3, not Vite PWA.
2. **Routing** → Minimal `Stack` root layout (`src/app/_layout.tsx`), typed routes under `src/app/(auth)`, `(tabs)`, `token/[mint]`, `strategy/[id]`, `order/[id]`, `modal/`, `+not-found.tsx`, `+native-intent.tsx`.
3. **Styling** → `StyleSheet` + theme tokens from `constants/theme.ts`; no Tailwind/shadcn/ui.
4. **Delivery** → Expo Build (EAS) dev/preview/production builds; `eas.json` profiles dev/preview/production.
5. **Push** → `expo-notifications` + Expo Push Service, channel `trading` (high) + `system` (low); register devices via `POST /devices`.
6. **Device storage** → `expo-secure-store` (Android Keystore) with `requireAuthentication` on refresh tokens; optional biometric via `expo-local-authentication`.
7. **Charts** → `victory-native` (Skia) or `@shopify/react-native-skia`; never lightweight-charts DOM renderer.
8. **Environment vars** → Public values prefixed `EXPO_PUBLIC_*` embedded in JS bundle; secrets only in server/EAS env vars.
9. **Monorepo** → `apps/mobile/`, `apps/api/`, `workers/`, `packages/` (unchanged pnpm/turbo).
10. **Live trading** → Disabled by default; explicit enable required at install time. Keep live mode off until risk controls & signing validated.
11. **Neon**: Treated as *backend-only* data layer (pooler PgBouncer txn mode, direct URL for migrations). The mobile client talks to Fastify API, never to a database.
12. **Background sockets** → Foreground-only WebSocket ticket (`wss://.../ws/v1?ticket=...`); close on `AppState` inactive; reconnect with exponential backoff + jitter.
13. **Money** → Decimal strings / BigInt internally; no float math on balances/P&L.
14. **OTA** → New native module/permission requires new binary build (no update).

## Open / unresolved decisions
- **Android-only build**: Confirmed — we are building a pure Android mobile app only; no need to split Phase 1 as "move root to apps/mobile" vs "introduce monorepo later". Treat `src/app` + `apps/mobile/` as one app; monorepo (`apps/api`, `workers/`, `packages/`) introduced in Phase 2.
- Provider APIs needing revalidation before production: GMGN (conditional), Trojan (limited), Axiom (research only), Pump.fun / PumpSwap (primary execution), Jupiter (routing helper only).
- Signer service URLs (`SIGNER_SERVICE_URL`, `SIGNER_SERVICE_TOKEN`) still TBD.
- Neon Postgres connection modes (pooler vs direct) confirmed above; verify PgBouncer txn-mode setup.
- Background WebSocket limits / max concurrent connections (background sockets die).
- Whether to adopt Neon as the primary data store vs managed Postgres/Redis.
- Emergency-stop confirmation modal UX and exact scope of "cancel pending strategies".
- Maestro E2E flows to be built on Android emulator/device with a dev build.

## Next steps (immediate)
1. Resolve Phase 1 decision (move root app to `apps/mobile` vs keep root + monorepo).
2. Scaffold `apps/mobile/` structure per plan.md (routes, components, hooks, services, stores, constants, utils, assets, app.json, eas.json, tsconfig.json, package.json).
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
