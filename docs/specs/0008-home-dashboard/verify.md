# Verify: Home dashboard · spec 0008 · updated 2026-12-09

_Steps derived from spec 0008 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] Open Home → confirm the order is Account snapshot, Automation, Open positions, Recent activity, then Explore Discover → AC-1
- [ ] Inspect the default Account snapshot → Mode, Balance, Exposure, Realized P&L, Unrealized P&L, and Daily loss all say Unavailable; no zero balance, SOL amount, or mode control appears → AC-2
- [ ] Supply an available account fixture → the mode label and exact server supplied decimal strings render without client accounting or a client selected mode → AC-2
- [ ] Inspect the default Automation section → Bot state, Emergency stop, and Active strategies say Unavailable; no emergency stop action appears → AC-3
- [ ] Open Automation View all → AI Bot opens → AC-3
- [ ] Inspect the default Open positions section → it says Position data is not connected and does not claim No open positions → AC-4
- [ ] Supply available position fixtures → rows preserve server supplied order, display the supplied token label, and show missing exposure or valuation as Unavailable; an available empty list alone shows No open positions → AC-4
- [ ] Supply a token without usable metadata → the display uses the validated shortened mint supplied by the server, never an invented name → AC-4
- [ ] Open Positions View all → Portfolio opens → AC-4
- [ ] Inspect the default Recent activity section → no event, token, strategy, status, or event time is invented → AC-5
- [ ] Supply available activity fixtures → each row shows its event type, token or strategy label, status, and source event time in the supplied order → AC-5
- [ ] Open Activity View all → AI Bot opens → AC-5
- [ ] Exercise loading, unavailable, empty, and populated section props independently → loading uses section sized skeletons, and one unavailable section does not hide healthy sections → AC-6
- [ ] Supply sections with different valid `asOf` times → each section displays only its own source time; the default unavailable shell shows no freshness time → AC-8
- [ ] Open Explore Discover → the Discover tab opens → AC-1
- [ ] Check keyboard or assistive navigation, large text, and narrow screens → actions remain reachable in reading order, links have distinct names, decorative icons stay hidden, text wraps, and touch targets remain at least 48 dp → AC-1
- [ ] When the emergency stop feature lands, open its Home entry → the confirmation route opens without activating the stop from Home → AC-3

## Commands

- [ ] `npx tsc --noEmit` → TypeScript completes without errors → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
- [ ] `npx eslint "src/app/(tabs)/index.tsx" "src/components/home-dashboard.tsx" "src/features/home/dashboard.ts" --fix=false --cache=false` → lint completes without errors → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
- [ ] `npm run test:logic` → existing logic tests pass → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6

## Deferred integration checks

- [ ] After the authenticated API lands, request a dashboard without a session and with another subject’s data → the request fails closed and exposes no account values → AC-9
- [ ] After refresh lands, exercise focus, pull, foreground interval, and background pause → requests follow the lifecycle and concurrent triggers coalesce → AC-7
- [ ] After refresh lands, fail a refresh with a prior validated snapshot → the prior values remain visible with a prominent stale label and their original source times → AC-7, AC-8
- [ ] Change the authenticated subject or server selected mode, then sign out or expire the session → prior private values clear and delayed earlier responses are ignored → AC-7, AC-8, AC-9
- [ ] Restart the app session → no dashboard snapshot persists → AC-7

## Acceptance-criteria coverage

- AC-1: section order, navigation, and accessibility steps
- AC-2: unavailable account values and validated account fixture steps
- AC-3: unavailable bot values, AI Bot navigation, and deferred emergency confirmation step
- AC-4: unavailable, populated, missing metadata, empty, and Portfolio navigation steps
- AC-5: unavailable and populated activity steps plus AI Bot navigation
- AC-6: independent section state steps and static checks
- AC-7: deferred refresh and session lifecycle steps
- AC-8: independent source time steps and deferred stale handling steps
- AC-9: deferred authenticated API and session reset steps
