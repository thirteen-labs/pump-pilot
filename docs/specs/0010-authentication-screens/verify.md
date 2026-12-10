# Verify: Sign in and session screens · spec 0010 · updated 2026-12-11

_Steps derived from spec 0010 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. The four manual steps below are the re-verify set for the `/debug` fixes that followed the 2026-12-11 code review (`docs/reviews/2026-12-11-main.md`); the first `/check verify` run (2026-12-11) ended BLOCKED on AC-5 network/rate-limit wording, AC-9 native persistence, and AC-10 larger text size, which still need a device or development build run._

## UI / manual

- [ ] Revoke this session on another device, then sign out here → the server has already ended the session, so sign out clears local state and returns cleanly to the public app instead of looping on "try again" → AC-8
- [ ] Open a reset link, submit a password the server policy rejects → you stay on the reset form with the policy message, fix the password, and succeed without requesting a new link → AC-4, AC-10
- [ ] Open a reset link while offline → the screen keeps checking state with a Try again action instead of declaring the link invalid, and succeeds once back online → AC-4, AC-5
- [ ] Cold start with a stale access token while offline → the app shows signed out state and never presents the stored email as signed in until the server confirms the session → AC-9

## Commands

- [x] `npm run test:logic` → 168 tests pass (23 files), including the guard decision table (`resolveGuardAction`), the hydration plan, definitive session-end and dead-reset-token classification, and single-attempt data-api command behavior with a stubbed fetch → AC-4, AC-8, AC-9
- [x] `npx tsc --noEmit` → clean typecheck → AC-1 through AC-11
- [x] `npx expo lint` → clean lint → AC-1 through AC-11

## Acceptance-criteria coverage

- AC-4 covered by the reset policy rejection and offline link check steps · AC-5 covered by the offline reset link retry step (network and rate-limit wording on sign in still open from the first verify run) · AC-8 covered by the sign-out-after-remote-revoke step · AC-9 covered by the offline stale-token cold start step (native SecureStore persistence still needs a development build) · AC-10 covered by the reset form recovery step (larger text sizes still need a device pass)
