# Progress: user profile screen (2026-12-11)

| Step | Status | Notes |
| --- | --- | --- |
| Inspect existing profile screen and available data | Done | Screen was an unconditional empty placeholder |
| Find user data source | Done | `useAuth()` session user: `id`, `email`, `emailVerifiedAt` (spec 0017); no profile endpoint exists |
| Implement signed-in / signed-out / hydrating states | Done | `src/app/user-profile.tsx` |
| Verify | Done | `tsc --noEmit` clean, `expo lint` clean |
| Tests | Caveat | 300/301 pass; the recurring 5s timeout in `tests/tracked/worker-stateful.test.ts` is pre-existing and unrelated |
| Visual check on device | Not run | Needs a signed-in session |

## Notes
- Reused `ObsidianScreen`, `ObsidianSurface`, `ObsidianText`, `ObsidianScreenHeading`,
  `ObsidianStatusLabel`, `EmptyStateCard` and `ObsidianActionLink`. No new component
  or dependency; no token, storage or secret is touched by the screen.
- Signed-in users are always email-verified server-side (sign-in returns a
  verification challenge otherwise), so "Email verified" is the normal state;
  the unverified branch is defensive for older sessions.
- Account ID is shortened for display but the full value is exposed as the
  accessibility label and the text is selectable.
- Signed-out state offers a Sign in action; signed-in state links to Sessions
  and Settings instead of duplicating the sign-out mutation already there.
