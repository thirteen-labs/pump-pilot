# Settings, Appearance, and About Progress Report

**Updated:** 8 December 2026

## Current progress

The Settings appearance and About feature is implemented and remains in progress. The build section is checked in [product scope](./docs/scope/product.md). Separate verify, test, fresh review, and documentation steps remain open. The governing spec is still In Progress in [0005](./docs/specs/0005-settings-appearance-and-about.md).

## Settings completeness follow up

The current Settings page was compared with acceptance criteria AC-1 through AC-10. It includes the four appearance modes, static API and provider details, and a Tools used link. The Tools used page shows curated technologies and production licenses summarized by type.

Broader controls such as risk limits, provider configuration, notification preferences, sessions, authorization, and privacy controls belong to feature 23, [Settings and privacy](./docs/scope/product.md). That feature still needs an architecture decision. You can run `/architect settings and privacy` before adding those controls.

## What is done

1. Settings supports Default, Dark, Light, and System appearance modes. The choice is saved on the device, with native SQLite key value storage and web local storage. Startup waits for hydration and the stored preference.
2. The appearance choices display as a 2 by 2 grid. Selection remains visible through the radio indicator, without a selected row background.
3. About App lists the approved API routes and generic Solana RPC provider label. The Tools used page lists curated tools and summarizes license types with package counts.
4. The build time catalog follows production dependencies, including optional and resolved peer dependencies. It reports missing license values and links recognized SPDX identifiers to SPDX. It only uses package license URLs supplied as metadata.
5. The decorative action icon is hidden from assistive technology through its wrapper. This replaces an `accessible` prop that caused a web console warning.
6. `spdx-license-ids` is a production dependency because the install hook runs the catalog generator. The generated catalog now contains 566 entries.

Key implementation files include [settings.tsx](<./src/app/(tabs)/settings.tsx>), [appearance-provider.tsx](./src/features/settings/appearance-provider.tsx), [tools-used.tsx](./src/app/tools-used.tsx), [tools.ts](./src/features/about/tools.ts), [licenses.ts](./src/features/about/licenses.ts), [license-catalog.mjs](./scripts/license-catalog.mjs), and [generate-licenses.mjs](./scripts/generate-licenses.mjs).

## Review and verification

The code review covered the appearance storage and startup path, palette selection, the Settings controls, the Tools used page and external links, and catalog generation. The install hook dependency and web accessibility warning were corrected.

The following checks passed after the fixes:

1. `npm run test:logic`, 27 tests passed.
2. `npm run lint`.
3. `npx tsc --noEmit`.
4. `npm run licenses:generate`, 566 entries generated.
5. The existing app page on port 8081 showed the appearance grid at mobile and desktop widths.

The browser page can be opened at [localhost:8081/settings](http://localhost:8081/settings). No replacement server was started.

## Where another agent can start

1. You can begin with [AGENTS.md](./AGENTS.md), then read the feature row in [scope index](./docs/scope/index.md), [product scope](./docs/scope/product.md), and the build sections of [0005](./docs/specs/0005-settings-appearance-and-about.md).
2. You can inspect `git status --short` before editing. As of 8 December 2026 this checkout is on `main` with only `src/features/about/licenses.generated.ts` modified, a line-ending artifact with no content diff. The latest commit, `69fa196`, adds the Proposed portfolio accounting spec `0006`. Preserve existing edits. Do not reset, revert, or stage unrelated files.
3. The next useful workflow step is `/check verify settings appearance and About`. The dedicated `/test`, fresh review, and documentation steps are also still open in scope.
4. You can use the existing browser page on port 8081 for visual checks. Do not start a replacement server.

## Rules and working method

1. You can keep About content static. Do not expose server addresses, RPC URLs, database URLs, health routes, credentials, or undocumented provider names.
2. You can keep using Expo Router, the shared palette tokens, and the existing React Native component patterns. Avoid one off colors and sizes.
3. Before changing Expo or React Native APIs, check the installed Expo major version in `package.json` and use the matching Expo documentation. Do not hand edit generated `ios` or `android` directories.
4. You can run `npm run test:logic`, `npm run lint`, `npx tsc --noEmit`, and `npm run licenses:generate` for the relevant checks. This project uses npm.
5. You can review the current feature directly. Keep any follow up edits narrow, and preserve unrelated worktree changes.

## Notes for the next pass

The feature remains In Progress until its separate verify and test steps are completed. npm reported three moderate audit findings during installation; they were not investigated or automatically fixed. npm also reported that the existing `esbuild` install script is blocked by the current install script approval policy. Do not change that policy as part of this feature.

## Session note — 8 December 2026

Re-checked the checkout: `npm run test:logic` (27/27 tests), `npm run lint`, and `npx tsc --noEmit` all pass. No application code was changed; the only dirty file remains the line-ending artifact described above. `expo-doctor`, `server:build`, the live server smoke test, and on-device Android verification were not re-run this session.

## Session note — Tools used replaces the license screen

The Settings "Licenses" entry and `/licenses` route were replaced by a "Tools used" entry and `/tools-used` route. The new page lists curated tools with verified public links and summarizes the generated license catalog by license value with package counts; it does not list individual packages. The generator and its build hooks were kept, so license data still comes from the production lockfile. Spec `0005` and the feature row in `docs/scope/product.md` were updated to match.

Re-checked after the change: `npm run test:logic` (28/28 tests), `npx expo lint`, and `npx tsc --noEmit` all pass. Visual verification on the existing port 8081 page and on-device checks were not run this session.

## Session note — Status center linked from Settings (2026-12-10)

A public Status center shipped this session (`/status`, linked from a new Service section in Settings): server component health via the new `GET /api/health/status` route, device network state via `expo-network`, and a sign-in-required Activity placeholder until authentication exists. Settings appearance/About behaviour is unchanged. Full record: [work/progress-2026-12-10.md](./work/progress-2026-12-10.md). Checks after this session: `npm run test:logic` 93/93, `npx tsc --noEmit` and `npx expo lint` clean, `npm run server:build` succeeds (5 API routes).

## Session note — Bonding-curve spot pricing and paper execution (2026-12-10)

Follow-up build shipped the same day (spec [0016](./docs/specs/0016-bonding-curve-pricing.md)): newly discovered tokens record their Pump.fun bonding-curve account; `GET /api/tokens/:mint/price` serves a live spot estimate from its virtual reserves (rate limited; unavailable states stay explicit); token detail shows spot price and creator history (`?creator=` with exact count); Paper Preview now quotes at the spot estimate (60s TTL) and executes locally through the FIFO ledger at that estimate with zero swap fee, stated in the UI; the market worker heartbeats its checkpoint so Status can tell a live worker from a stalled one. Checks: `npm run test:logic` 107/107 (16 files), typecheck/lint clean, server export succeeds (6 API routes), live price/creator/status/rate-limit smoke tests pass against the local database and RPC. Full record in [work/progress-2026-12-10.md](./work/progress-2026-12-10.md).

## Session note — Commit and bonding-curve backfill (2026-12-10)

All work through the pricing session was committed (`ef81196`). A follow-up slice then closed the legacy-row pricing gap: the Pump bonding curve was verified to be the PDA `["bonding-curve", mint]` (reproduces a known CreateEvent curve exactly), implemented in `src/server/market/pump-pda.ts`, and `npm run db:backfill-bonding-curves` backfilled pre-migration rows only after RPC-verifying Pump ownership and readable reserves. Both legacy local tokens now return fresh spot prices. Checks: 113 Vitest tests (17 files), typecheck/lint clean. Details in [work/progress-2026-12-10.md](./work/progress-2026-12-10.md) (Follow-up 3).

## Session note — Curve-completion detection (2026-12-10)

Graduated tokens no longer fall through to a generic unavailable price: the bonding-curve `complete` flag (offset 48, verified against 52 sampled completed curves whose reserves are zeroed at graduation) drives a distinct `completed` price status, a "Graduated" state on token detail, and a graduation-specific block in Paper Preview. Verified live against a real completed curve (local row temporarily swapped and restored). Checks: 114/114 tests, typecheck/lint clean, server export (6 routes). See Follow-up 4 in [work/progress-2026-12-10.md](./work/progress-2026-12-10.md).

## Session note — Authentication service (#5, 2026-12-10)

The auth backend specified by spec 0017 is built and verified: self-hosted email-and-password accounts (no external provider, keeping the $0 phase credential-free), scrypt password hashes, 6-digit email verification, opaque access tokens with rotating refresh tokens (reuse of a rotated token revokes the session), server-side session list/revocation, and single-use password reset links that revoke all sessions on completion. Email sits behind a mailer interface — a gitignored local dev outbox for now, a real provider later. A 30-check live smoke (`work/smoke-auth.mjs`) covers the full flow including the anti-enumeration generic responses. Checks: 128/128 tests (19 files), typecheck/lint clean, server export (18 routes). The mobile sign-in screens (#31) consume this contract next. See Follow-up 5 in [work/progress-2026-12-10.md](./work/progress-2026-12-10.md).

## Session note — Sign-in and session screens (#31, 2026-12-10)

The #31 screens from spec 0010 are built against the 0017 service: `(auth)` route group (sign in, create account, verify email, recover account, reset password), a `/auth/reset` link landing that moves the token into memory and strips it from the route, and a guarded `/sessions` screen (device list without IP/location, confirmed revoke-one/revoke-all, server-confirmed sign-out). `src/features/auth/` owns the typed client (single-attempt commands, spec error copy), SecureStore-backed session storage (memory-only on web), hydration + single-flight refresh, and the in-memory challenge/reset/pending-destination state; the root layout's `AuthGuard` is the single owner of post-sign-in redirects, and the Settings Account row now leads to Sign in / Sessions. `expo-secure-store` was added via `npx expo install` (SDK 58 docs checked first); native use needs a development build. Checks: 148/148 tests (22 files, +20 auth), typecheck/lint clean, expo-doctor 20/20, server export succeeds, and a 14-check live client-layer smoke (`work/smoke-auth-client.ts`) passes against the local server. Remaining: `/check verify` for #31, on-device tap-through, real mail provider + public app-link host. See Follow-up 6 in [work/progress-2026-12-10.md](./work/progress-2026-12-10.md).
