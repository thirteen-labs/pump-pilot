# Responsive UI check — progress

Updated: 9 December 2026

Goal: final UI pass so every screen fits phones, small phones, tablets, and desktop web without overflow or stretched layouts.

## Result: done

- [x] Start Expo web dev server (`npm run web -- --port 8081`)
- [x] Inspect every route at 320x568, 390x844, 768x1024, 1440x900
- [x] Record concrete overflow / stretching / tap-target issues
- [x] Apply minimal reusable fixes (shared components/tokens)
- [x] Re-check all routes at all widths
- [x] Run lint, typecheck, logic tests
- [x] Review changed code twice
- [x] Report results and note generated-file side effects

## Issues found and fixed

1. Content cards stretched edge to edge on wide screens. `ObsidianScreen` now caps content at `MaxContentWidth` (800) and centers it; Discover's `FlashList` does the same. Verified: Home cards start at x=313 with width 800 at 1440px.
2. The floating tab bar stretched almost full width on desktop/tablet. It now uses shared `TabBarHeight`/`TabBarMaxWidth` tokens, `alignSelf: 'center'`; measured as a centered 207px pill at 320/390/768/1440.
3. Last content could sit under the floating tab bar. `ObsidianScreen` now reserves `TabBarHeight + safe-area bottom + spacing`. Verified by scrolling Home to the bottom: the final action link clears the bar.
4. Discover card contents (search, filters, sorting, token rows) did not stretch inside `ObsidianSurface` on wide screens — search stayed narrow and labels bunched together. Added `alignSelf: 'stretch'` to those rows; verified at 768 and 1440.
5. Portrait lock prevented tablet landscape. `app.json` now uses `orientation: "default"` and `ios.supportsTablet: true`.

## Verification

- Browser checks on all routes: `/`, `/discover`, `/portfolio`, `/ai-bot`, `/settings`, `/tools-used`, `/token-detail`, `/paper-preview` at 320, 390, 768, 1440 widths: no horizontal overflow (`scrollWidth === innerWidth`), no clipped controls.
- `npx tsc --noEmit` passed.
- `npx expo lint` passed.
- `npm run test:logic` passed (9 files, 31 tests).
- Tablet/desktop screenshots saved in the browser session; `work/responsive-frame.html` is the iframe harness used for viewport emulation.

## Notes for the next agent

- The dev server started for this check is still at http://localhost:8081; the in-app browser tabs opened for this check were closed.
- `npm run web` regenerated `src/features/about/licenses.generated.ts` from the working-tree `package-lock.json` (573 entries, previously 566). This is generated output, not an intentional edit; do not revert it without regenerating.
- `app.json` had concurrent asset-path edits from another actor; only the orientation and `ios.supportsTablet` lines were changed here.
- Native on-device checks (iOS/Android, real safe-area insets, landscape rotation) were not run; only Expo web was verified.

## Follow up — header icons and user profile (same session)

- Added reusable `src/components/app-header.tsx`: `AppHeaderBrand` (black.png when light, favicon.png otherwise) and `AppHeaderProfileButton` (48x48 Iconoir UserCircle link to `/user-profile`).
- Wired both into the root Stack and the tab navigator via `headerLeft`/`headerRight`, so every screen gets them. Stack screens keep a visible way back through their existing action links; added a "Back to Settings" link to `tools-used.tsx`, which had none.
- Added placeholder `src/app/user-profile.tsx` using `EmptyStateCard` and registered it in the root Stack as "User profile".
- Browser verified: icons render at 320px and 1000px with no overflow; profile icon navigates to `/user-profile`; brand icon switches to black.png in Light and favicon.png in Dark/System/Default; no console warnings. Stored appearance was restored to `default`.
- Final checks passed: `npx tsc --noEmit`, `npx expo lint`, `npm run test:logic` (31/31).

## Follow up — Portfolio lock icon

- Replaced the "Locked" text under the Live mode option with a muted Iconoir `Lock` icon; the option keeps the "Live" name and a 48px touch target.
- Kept the label available to assistive technology via `accessibilityLabel="Live, locked"`; the decorative icon wrapper is `aria-hidden`.
- Browser verified the Live option renders "Live" plus one lock icon, no overflow; `npx tsc --noEmit`, `npx expo lint`, and `npm run test:logic` (31/31) pass.
