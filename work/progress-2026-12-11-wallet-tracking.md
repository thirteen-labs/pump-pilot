# Wallet tracking build progress

Date: 2026-12-11
Command: `/develop wallet tracking`
Spec: `docs/specs/0020-wallet-tracking.md` (status moved Proposed to In Progress at build start)
Scope: `docs/scope/market.md` feature 10, milestones under Build it

## Gate check

- Spec exists and names the source for every value in its Value sourcing table.
- No owed decision found at the gate. Build covers the logic track and the UI track.

## Plan in order

1. Migration for tracked wallet tables plus the job subject column, plus shared contracts. AC-1, AC-3, AC-9.
2. Pure metrics derivation with portion events. AC-4, AC-5, AC-6.
3. Tracked wallet service. AC-1, AC-7, AC-9, AC-10.
4. Sync worker subject with completion snapshot rebuild. AC-2, AC-3, AC-8.
5. API routes behind the shared limiter. AC-1, AC-6, AC-7.
6. Watch list and wallet detail screens with trade drill down. AC-5, AC-6, AC-8.
7. End to end proof on the production build. AC-2, AC-4, AC-5.
8. Typecheck, lint, and logic tests. Then update scope boxes only for what landed.

## Log

- Started. Exploration of the own wallet path (spec 0006) is running to reuse its decoder, derivation, jobs, and screens.
- Built in plan order: migration `0008` plus shared contracts, pure derivation, service, worker subject with poison-signature skip and cap continuation, four routes, client plus screens. Migration applied and schema confirmed.
- `npx tsc --noEmit` and `npx expo lint` clean. `npm run test:logic`: 261 tests pass, including 7 derivation tests in `tests/tracked/derive.test.ts`.
- End to end proof on the production build (`npm run server:build`, then `work/smoke-tracked.ts` against it): all checks pass — add 201, duplicate 200, invalid 400, honest zero snapshot, real sync settling `ready`, snapshot recomputed from saved trades, paged trades walk, delete 204 twice, gone 404. Throwaway user cleaned up.
- Notable fixes during build: address trim in the add contract (pasted addresses with spaces), cursor bigint parsing guarded, list sort kept in memory so ordering is exact (maximum 25 entries per user).
- Scope boxes: Build it (5 sub boxes) ticked in `docs/scope/market.md` on the evidence above. Verify, Test, Review, Document left unticked for their own commands.
- Known limits: free Solana RPC tier rate limits busy wallets (429 retries to failed, last snapshot kept); `swap_fee_lamports` stays null because the existing decoder never identifies swap fees.
- All changes are uncommitted on `main`.
- `/check verify`: BLOCKED in part. Fresh API smoke all pass, extra ownership and paging checks all pass (other user 404s, delete 204 with owner entry intact, stable cursor paging, invalid cursor 400), and the watch list screen showed the added wallet with syncing state and unknown realised profit. Not exercised live: wallet detail screen (browser session lost in two server restarts), poison signature skip, cap continuation, a real eligible wallet, and failed run snapshot retention. Verify box left unticked.
- `/test`: added 26 tests (contracts, client flatten and error mapping, mint normalisation). Full logic suite passes at 287 tests across 38 files. Test box ticked. Note: `test-preferences.json` still says gate only from the foundation commit and is stale against the real vitest suite.
- `/check review`: fresh subagent review, verdict Changes requested, zero blockers, four majors (cap continuation stopAt handling, provisional known basis persisted after failed runs, detail polling over the shared rate limit, untested stateful paths), four minors, three nits. Findings in `docs/reviews/2026-12-11-main-wallet-tracking.md`. Review box ticked; majors are open for a fix pass, not fixed by review.
- `/document`: pull request text produced in chat only, nothing sent or created through gh. Document box ticked.
- Feature status stays In Progress: verify facets and review majors remain open.

## Takeover review (second pass over the built code)

- Reviewed migration, contracts, derivation, service, worker subject, routes, client, and screens against spec 0020 AC-1 to AC-10. The slice matches the spec: dedupe predicate matches migration 0007 verbatim, snapshot rebuilds once at job completion, poison signatures skip and mark incomplete, capped runs chain continuations, eligibility needs 20 closed trades over 30 days with ready sync, complete history, and known basis.
- Small fixes applied in this pass: sync state now reads `incomplete` when the history flag stays set after a poison signature; list cursor decoding rejects a zero or negative denominator; the worker uses the shared `SOL_MINT` constant instead of a literal; win rate divides by closed portions as AC-5 states.
- Gates rerun in this pass: `npm run test:logic` 287 tests pass (38 files), `npx tsc --noEmit` clean, `npx expo lint` clean, `npm run server:build` clean, and the smoke proof passed again on the fresh build. Throwaway users cleaned up, test server stopped.
- Left untouched and uncommitted: `.easignore` plus `work/progress-2026-12-11-apk-ignore.md` (a separate side task in the same tree) and the scratch helper `work/verify-extra.ts`. They stay in the working tree for their owner.

## Review pass fixes (`docs/reviews/2026-12-11-main-wallet-tracking.md`)

- A fresh review of this slice landed mid-build (verdict: changes requested, 4 majors, 4 minors, 3 nits). Fixed before commit:
  - Worker honors the stop boundary on chained continuations and manual resumes (new `last_resume_boundary` column persisted at completion; migration 0008 amended and reapplied locally), so capped incremental syncs no longer re-read the whole saved history.
  - New trades insert with unknown basis; derivation at completion writes known/partial, so no sell reads as known during a running or failed sync.
  - Detail screen polls only the entry query while syncing and refetches trades when the sync settles, keeping combined polling inside the shared limiter.
  - Derivation lot queues use an index pointer instead of array shift; list cursor BigInt fields are digit-validated; poison-signature branch extends the lease like the normal branch; audit check name aligned with the migration; the duplicate `BasisStatus` type in `src/server/tracked/types.ts` removed in favor of the shared contract type.
  - Added derivation edge tests for break-even closes and partial basis blocking eligibility.
- The stateful coverage major was closed by the test pass in the same tree: gated DB tests (`tests/tracked/service-stateful.test.ts`, `tests/tracked/worker-stateful.test.ts`, skipped when no database is configured) now cover the cap, duplicate add, cooldown precedence with resume boundary, owner scoping, poison skip, cap chaining, fingerprint conflict, and snapshot retention. They were reviewed and folded into the final gate run before commit. The stale `test-preferences.json` minor was closed by the same pass (tool now vitest, gate typecheck+test:logic+lint), and that file rides along in this commit.
- Gates after the fixes: `npm run db:migrate` applied clean, `npm run test:logic` 289 tests pass (38 files), `npx tsc --noEmit` clean, `npx expo lint` clean, `npm run server:build` clean, smoke proof ALL PASS on the rebuilt bundle (sync ready, snapshot recomputed from saved trades, delete 204 twice, throwaway user removed). The local portable Postgres had to be restarted after an app server restart interrupted the first smoke rerun; it is left running as before.
- Scope boxes at commit time: Build, Test, Review, and Document ticked in `docs/scope/market.md`; Verify it stays unticked (no PASS verdict recorded for this feature).
