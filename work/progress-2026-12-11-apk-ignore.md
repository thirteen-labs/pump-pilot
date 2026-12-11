# Progress 2026-12-11 — Keep files in GitHub, out of the APK build

## Request
Commit/push files to GitHub as usual, but prevent them from entering the
`.apk` build.

## Answer (three separate layers)
1. **GitHub** — governed by `.gitignore`. Nothing changed; all files below
   remain tracked and committed normally.
2. **EAS upload** — governed by `.easignore`. New file created. Per Expo docs
   (https://docs.expo.dev/build-reference/easignore/), `.easignore` *replaces*
   `.gitignore` for uploads, so every `.gitignore` rule was replicated first
   (secrets, `dist/`, `node_modules/`, key files), then additions appended.
3. **APK contents** — governed by Metro bundling. Only code reachable from
   `expo-router/entry` plus referenced assets/native deps enter the APK.
   `src/server/**` is imported only by web routes in `src/app/api/**`
   (verified by grep: all 73 imports are in `+api.ts` files), so it was
   already absent from the native bundle; excluding it from the EAS upload
   additionally stops server/auth/DB code being sent to Expo's build servers.

## `.easignore` additions (all remain on GitHub)
- `.git`, `/docs`, `/README.md`, `/report.md`, `/AGENTS.md`
- `/tests`, `/test-preferences.json`
- `/work`, `/drizzle`
- `/.github`, `/.vscode`, `/.agents`, `/skills-lock.json`, `/docker-compose.yml`
- `/src/server` (web/server build runs locally via `npm run server:build`,
  which does not use `.easignore`)

Deliberately kept uploaded: `/scripts` (`eas-build-post-install` runs
`scripts/generate-licenses.mjs`), `src/app/api/**`, all `src/**` client code,
`assets/**`.

## Verification
- Simulated EAS upload with the `ignore` npm package (same matching semantics):
  145 files kept (1.77 MB) vs 1020 ignored (74.68 MB, mostly the already-gitignored
  `dist/`). Spot checks: `.env`, `docs/**`, `tests/**`, `src/server/**`,
  `drizzle/**` ignored; `src/app/_layout.tsx`, `scripts/generate-licenses.mjs`,
  `app.json`, `assets/**` kept.
- Android `expo export` run to confirm the native bundle contains no server
  code (pending result at time of writing).

## Real APK-size levers found (not yet applied — need owner's call)
- Inter fonts: 4 weights × ~334 KB ≈ 1.34 MB in the APK. Subsetting or
  reducing weights would cut this.
- Header brand images `black.png`/`favicon.png` are 1024×1024 but render at
  28×28 (`src/components/app-header.tsx`). Downscaling to ~128 px saves ~220 KB.
- Unreferenced assets (`green-icon.png`, `name.png`, `name-black.png`,
  `name-grey.png` ≈ 232 KB) are not bundled into the APK already; kept in the
  repo/upload in case they are wanted later.
- All installed native deps are imported somewhere in `src/`, so no unused
  native module was found to simply drop.
