# UI skills audit and improvements (2026-12-11)

## Progress record

| Step | Status | Notes |
| --- | --- | --- |
| Find UI skills | Done | Expo `skills` plugin, framework tier (see below) |
| Compare skills against current UI | Done | Findings below, plus a full 22-screen review |
| Fix design-system drift (second theme system) | Done | Removed `themed-text`, `themed-view`, `use-theme`, and the `Fonts`/`Spacing`/`ThemeColor` tokens only they used |
| Fix tab bar gaps (labels, shadows, clearance) | Done | Labels on, shadows off, Discover list clears the bar |
| Fix screen bottom padding leak | Done | `ObsidianScreen` now clears the tab bar only on tab screens |
| Add press feedback + data-text affordances | Done | Action link, text link, tab-selectable metrics, tabular figures |
| Add semantic error color | Done | `palette.colors.error` applied to all error text styles |
| Typecheck + lint | Done | `tsc --noEmit` clean, `expo lint` clean |
| Logic tests | Done (with caveat) | First full run 41 files / 301 passed; later runs show 2 pre-existing 5s timeouts in `tests/tracked/worker-stateful.test.ts` (different cases each run; server worker + DB seeding, no UI code involved). Flaky. |
| Re-run audit greps | Done | Zero hardcoded hex outside theme, zero legacy shadows |

## Skills found

Searched the local `.agents/skills` (only Expo data/setup skills) and the public
[expo/skills](https://github.com/expo/skills/tree/main/plugins/expo/skills) index.
The UI skills in the open-source framework tier are:

| Skill | Covers |
| --- | --- |
| `expo-native-ui` | HIG/Material styling, semantic colors, controls, icons, shadows, responsive layout, behavior |
| `expo-design-system` | One token source of truth, reusable component contract, drift audits, "native slop" tells |
| `expo-ui` | `@expo/ui` native components before RN/community equivalents (sheets, pickers, switches, grouped lists) |
| `expo-animation` | Motion gating, UI-thread animation, press feedback, haptics, reduced motion |

They were read from the upstream `SKILL.md` files; the audit rubric from
`expo-design-system/references/audit.md` and the anti-pattern list from
`native-slop.md` were used for the comparison. Skills were **not** copied into the
repo — this remains a comparison, not a dependency change.

## Comparison: skill guidance vs. current app

| Guidance | Current state | Verdict |
| --- | --- | --- |
| One theme entry point; never a second system beside an existing one | `Obsidian`/`AppPalette` + `usePaletteStyles` drives all screens, but a dead second system survives: `ThemedText`, `ThemedView`, `useTheme`, `Fonts`, `Spacing`, `ThemeColor` (unused by any screen) | **Gap** |
| Keep tab labels visible; icons never carry meaning alone | `tabBarShowLabel: false` on all five tabs | **Gap** — also violates spec 0002 AC-2 and §"Labels remain visible" |
| No drop shadows; surface layering via fill + border only (spec 0002 visual tokens) | Floating pill tab bar uses `elevation: 12`, `shadowColor`, `shadowOpacity: 0.4`, `shadowRadius: 24` | **Gap** — also violates spec 0002 "Elevation: No drop shadow" |
| Account for top and bottom safe area; content must clear the tab bar | `ObsidianScreen` subtracts `TabBarHeight` + inset; `discover` list uses a hardcoded `paddingBottom: large * 4` instead | **Partial gap** |
| Every tappable gives pressed feedback; role/label exposed | `AppHeaderProfileButton`, `home-dashboard` links, `FilterChip`, `AuthPrimaryButton` comply; `ObsidianActionLink` and `AuthTextLink` have no pressed state | **Gap** |
| `selectable` on data/error text; `tabular-nums` for counters/figures | Mint address is selectable; dashboard metrics and other figures are not | **Gap** |
| Native controls from `@expo/ui` before RN built-ins | No switches, pickers, sliders, sheets or grouped forms in the current screens; no `@expo/ui` usage to migrate | No gap today |
| Motion must pass the frequency gate; no custom entrance animations | No custom motion; default Expo Router transitions | OK |
| Four states for data screens (loading / error / empty / content) | Home sections, Discover feed and auth screens implement all four; no spinner-blink or false empty state found | OK |
| No legacy `TouchableOpacity`, `Modal`, `Alert.alert`, `LinearGradient`, raw `PlatformColor`, intrinsic `img`/`div` | Grep: zero hits | OK |
| `@expo/ui List` only for short fixed groups; `FlashList` for feeds | `ObsidianList` wraps `FlashList` for the feed | OK |
| Line length capped on wide screens | `MaxContentWidth` applied to screen containers and list frame | OK |

### Audit greps (before fixes)

Source: `src/**/*.tsx`. SLOC ≈ 5.2k across screens/components.

| Category | Escapes | Score / 100 SLOC | Reading |
| --- | --- | --- | --- |
| Hardcoded hex outside theme | 1 (tab bar shadow, being removed) | < 0.5 | Healthy |
| Raw `fontSize` | 8, all in dead `themed-text.tsx` | < 0.5 | Healthy once dead code removed |
| Legacy shadow/elevation | 5, all in the tab bar | ~0.1 | Localised, fixing |
| `TouchableOpacity`/`Modal`/`Alert`/`LinearGradient` | 0 | 0 | Healthy |

Token usage in live screens is already strong: `fontSize`, `fontFamily`, spacing
and colors go through `AppPalette`. The drift is structural (two systems) and
behavioural (missing labels/pressed feedback), not a wall of hardcoded values.

## Fixes applied

1. **One design system.** Deleted the unused `ThemedText`/`ThemedView`/`useTheme`
   pair and the `Fonts`/`Spacing`/`ThemeColor` tokens only they consumed.
   `Obsidian`/`AppPalette` is now the only token/component source.
2. **Tab bar.** `tabBarShowLabel: true` with a tokened semibold 12sp label;
   removed `elevation` and all four shadow properties — layering stays fill +
   border, per spec 0002. The custom icon-centering style was dropped so the
   labeled layout uses the navigator's defaults.
3. **Bottom clearance.** `ObsidianScreen` gained an opt-in `tabBarInset` prop,
   set only on Home, AI Bot, Portfolio and Settings. Stack/auth screens no
   longer lose ~100px to a tab bar that is not there. Discover's FlashList now
   uses `TabBarHeight + bottomInset + large` instead of a hardcoded `large * 4`.
4. **Press feedback and roles.** `ObsidianActionLink` and `AuthTextLink` now
   give pressed feedback; the action link announces as a `link`, not a `button`.
5. **Semantic error color.** Added `error` to `Obsidian.colors` and both
   `Colors` modes, and applied it to every error text style (auth, sessions,
   settings, portfolio, paper preview, tracked wallet).
6. **Data text.** Dashboard figures are `selectable` and use `tabular-nums`;
   Home's last raw `<Text>` now goes through `ObsidianText`.

## Verification

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | Clean |
| `npx expo lint` | Clean |
| `npm run test:logic` | 41 files / 301 passed on the first full run; later runs hit 2 flaky 5s timeouts in `tests/tracked/worker-stateful.test.ts` (server worker tests, unrelated to any file changed here) |
| Hardcoded hex outside `src/constants/theme.ts` | 0 (was 1) |
| `shadow*`/`elevation` | 0 (was 5) |
| `TouchableOpacity`/`Modal`/`Alert.alert`/`LinearGradient` | 0 |
| `ThemedText`/`ThemedView`/`useTheme` | 0 |

Not run: on-device visual check of the labeled tab bar at large system text and
on a narrow Android viewport. That is the one thing a grep cannot confirm.

## Deferred / needs a decision

- Replacing the branded floating tab bar with `NativeTabs` (`expo-router/unstable-native-tabs`)
  would fully satisfy the "floating pill tab bar" anti-pattern, but spec 0002
  deliberately chose Expo Router `Tabs` with Iconoir for the Obsidian glass
  treatment. Not changed here.
- Replacing the `borderWidth: 1` on every `ObsidianSurface` with grouped-list
  styling ("Everything's a Card" / "Wireframe Borders") is a broad visual change
  across every screen; intentionally left to a dedicated design pass.
- `@expo/ui` adoption: no current control needs it. Revisit when a sheet, picker,
  switch or grouped settings list is added.
- Keyboard-driven forms: no `KeyboardAvoidingView`/`react-native-keyboard-controller`
  on create-account, paper-preview's amount input, or the portfolio wallet/Live
  forms. A dependency + root `KeyboardProvider` is a separate decision; the
  ScrollView shells keep controls reachable by scrolling today.
- Feature-shaped gaps found during the screen review, deliberately **not** UI
  fixes: AI Bot is a non-functional "Paused" stub, Settings is mostly dead
  informational rows and leaks raw API paths, User Profile is an unconditional
  placeholder, and destructive actions are inconsistent (sign-out one tap vs.
  revoke two taps, remove confirmation never times out). These need product
  decisions and their own specs.
- `portfolio.tsx` is a 1,651-line monolith with non-virtualized lists; splitting
  it is a refactor, not a UI polish change.
