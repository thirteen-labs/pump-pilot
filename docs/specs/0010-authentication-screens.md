# 0010. Sign in and session screens

**Date**: 2026-12-08
**Status**: Implemented (screens, 2026-12-10) against the spec [0017](0017-authentication-service.md) service; on-device verification pending

## Summary

This spec designs the mobile screens for account entry, email verification, password recovery, and session management. It uses email and password, asks new users to verify their email, and lets them review and revoke signed in devices. Authentication rules and API details remain owned by the separate Authentication and sessions feature.

## Context

The app has no sign in or session routes. Settings currently says authentication is not configured, and the mobile shell has no account guard. The product scope calls for sign up, sign in, session recovery, remote session removal, and sign out, but the authentication provider, API contract, and token handling have not been designed.

This work is limited to the mobile screen contract. It does not select an authentication provider, implement password rules, or store credentials. Public Discover remains usable while protected account and trading actions require a valid session.

## Requirements

**User stories**:
- As a trader, I want to create an account and sign in with my email and password so I can use protected account features.
- As a trader, I want clear verification and recovery screens so I can regain access without exposing whether an email belongs to an account.
- As a trader, I want to review and end sessions on other devices so I can control account access.

**Acceptance criteria**:
- **AC-1**: The app provides sign in, create account, verify email, recover account, reset password, and session list screens using the existing Obsidian UI. Auth entry screens do not show the main tab bar.
- **AC-2**: Sign in uses email and password. Create account collects email, password, and password confirmation. Client checks catch missing or malformed input, while password policy and all authorization decisions remain server controlled. Password fields offer an accessible show or hide action.
- **AC-3**: A new account must verify its email using a six digit, single use code before protected screens unlock. The verification screen shows a masked email, code expiry when supplied, and resend availability. Successful verification creates a session and returns to the originally requested protected destination, or Home when there is no pending destination.
- **AC-4**: Recover account accepts an email and always displays the same confirmation regardless of whether the account exists. The email contains a single use reset link that expires according to the server policy. The reset screen handles valid, invalid, and expired links. A successful password reset returns to sign in with a success message and does not create a session.
- **AC-5**: Invalid sign in credentials use a generic message that does not reveal whether the email exists. Network, rate limit, expired verification, and expired reset link states are clear and recoverable without exposing secrets.
- **AC-6**: Signed out users can browse Discover. A protected action opens sign in and preserves its intended destination. An expired session shows an explanation, returns to sign in, and restores that destination after successful sign in.
- **AC-7**: The signed in session screen lists the current session and other sessions. Each row shows device name, platform, a current device label when applicable, signed in time, and last active time. It does not show IP addresses or approximate location.
- **AC-8**: A user can revoke one other session or all other sessions. Each remote revoke requires confirmation. Signing out the current device takes effect immediately, clears local private state, and returns to the public app. The server invalidates the revoked session; the client removes it from the list only after server confirmation.
- **AC-9**: Session restoration and session expiry are visible. The app shows a loading state while the auth service checks a saved session. Session persistence, refresh rotation, and credential storage are owned by the accepted auth design. The UI has no Remember me toggle.
- **AC-10**: Screens handle loading, empty session lists, API errors, resend cooldowns, and invalid input without losing the email field unnecessarily. All actions have accessible names and at least 48 dp touch targets, and remain usable with larger text.
- **AC-11**: Passwords, verification codes, reset tokens, and session credentials are never displayed in logs or copied into navigation labels. No auth or session data is stored by these screens outside the auth service's approved secure storage.

## Options considered

### Option 1: Add only a sign in screen

Add a sign in form and defer account creation, recovery, verification, and session review.

**Pros**:
- Smallest first screen change.
- Can be built before the complete account journey is known.

**Cons**:
- Users have no in app account creation or recovery path.
- It does not meet the product need to inspect and revoke other sessions.

### Option 2: Design account entry and session management as one mobile flow

Provide sign in, account creation, email verification, recovery, reset, and session management screens while leaving authentication rules and storage to their owning feature.

**Pros**:
- Gives each account access state a clear destination and recovery path.
- Makes protected navigation and session revocation visible in the app.
- Keeps the screen work separate from provider and credential decisions.

**Cons**:
- These screens cannot make real requests until the auth service contract exists.
- Deep links from email require app link configuration in the auth implementation.

### Option 3: Add wallet signature as account sign in

Use a connected wallet signature as the primary app identity and session entry method.

**Pros**:
- Avoids a separate password for users who already manage a wallet.

**Cons**:
- Couples account access to wallet availability and signing.
- The product keeps wallet tracking separate and read only, so wallet signing is not an appropriate default sign in requirement.

## Decision

**Chosen option**: Option 2: Design account entry and session management as one mobile flow.

Use email and password for account entry, require email verification, use a single use reset link for recovery, and show active sessions without location or IP details. Keep account and session operations in the auth service, not in screen state.

## Rationale

The scope already includes account creation, sign in, recovery, session rotation, and remote session removal. Planning only a sign in form would leave users without the other required access paths. A single mobile flow gives those operations clear screens while keeping the auth provider and storage decisions in the separate server feature.

Password recovery and session revocation are security sensitive. The UI therefore uses generic recovery confirmation, does not expose passwords or tokens, and treats server invalidation as authoritative. Discover remains public, so new users can inspect market data without first creating an account.

## Feature design

**Data model sketch**:

No new persistent entities are added by this screen feature. The auth service owns account and session records. The client consumes these view values:

- `SessionSummary`: opaque session ID for revoke requests, device name, platform, current session flag, created time, and last active time. Never return a raw access or refresh token to the session list.
- `VerificationChallenge`: opaque challenge ID, masked email, required code length of six digits, expiry time, and resend available time. The challenge ID is held in memory and is not a route parameter. The code is never passed through navigation.
- `ResetLinkState`: valid, invalid, or expired, supplied by the auth service after the app receives the one time reset link.

The auth service owns password requirements, session expiry, refresh rotation, code and link lifetime, retry limits, and account state transitions.

**Screen routes and structure**:

Use an Expo Router auth group with these path names:

| Route | Screen |
|---|---|
| `/(auth)/sign-in` | Email and password form, create account link, recover account link |
| `/(auth)/create-account` | Email, password, confirmation, and create account action |
| `/(auth)/verify-email` | Six digit code entry, masked destination, resend action, and expiry state |
| `/(auth)/recover-account` | Email form and generic request confirmation |
| `/(auth)/reset-password` | New password form for a valid reset link, with invalid or expired link recovery state |
| `/sessions` | Current session, other sessions, revoke one, revoke all others, and sign out this device |

The auth screens use a shared simple brand header and one primary action per screen. Keep account entry screens focused on forms. The session list is reachable from Settings. A revoked session confirmation dialog names the selected device; the revoke all dialog states that the current device will remain signed in.

The reset email link uses `https://<auth-application-host>/auth/reset?token=<single-use-token>`. The host is an auth deployment setting, not a hard coded application value. On app open, the auth link handler immediately passes the token to the auth service, then replaces the route with `/(auth)/reset-password` without the token in navigation state or history. The token remains in auth service memory only. The same HTTPS URL has a web fallback for devices without the app.

The root auth provider owns session hydration and route guards. Public routes are Discover, token detail, paper preview, Settings appearance and About, and auth screens. Home, AI Bot, and Portfolio may show their public screen shell, but private data and trading actions require a valid session. The Settings account row changes to Sign in while signed out and Sessions while signed in. `/sessions` is protected. The auth provider preserves only an allowlisted in memory destination when sign in is requested; it does not preserve external URLs or the pending destination across app restart. After login it uses route replacement, so Android back does not reopen sign in. If sign in is cancelled, back returns to the originating public screen, or Discover when sign in was opened directly. If a session expires, protected data is cleared, sign in replaces the protected route, and back returns to Discover.

**Flow transitions**:

- Protected action while signed out: save the requested route, open sign in, and restore the route after verified sign in. If no route is pending, return to Home.
- Create account: submit email and password, receive a `VerificationChallenge`, show email verification, accept a six digit single use code with the in memory challenge ID, then create a session and restore the pending route or Home.
- Unverified sign in: the sign in response returns the same kind of `VerificationChallenge`; open the verification screen without asking the user to submit a second sign up form. Resending uses the challenge ID and server supplied resend time. If the app restarts and loses the in memory challenge, sign in again to request a fresh challenge.
- Recover account: submit email, show the same confirmation for existing or unknown accounts, and await the email link. A valid link opens reset password. An invalid or expired link offers a new recovery request.
- Password reset: the auth service validates the one time link and supplies an in memory reset state. The screen collects a new password and confirmation, submits through the auth service, shows success, and returns to sign in. Do not automatically sign in. If reset was opened from recovery in the current app session, preserve the email for a new recovery request; otherwise ask for it again.
- App startup: show a neutral loading state while the auth service restores or refreshes a saved session. Do not show protected data until the service confirms a valid session.
- Session expiry: clear protected client state, show an expired session message on sign in, and restore the originally requested route after successful sign in.
- Revoke one or all other sessions: require confirmation, submit the request, and update the list only after the server confirms. If the result is unknown due to timeout, keep the list, mark it stale, and offer refresh. Revoke all other sessions leaves the current session active.
- Sign out current session: call the auth service without a confirmation prompt. Clear local private state and return to public Discover only after server invalidation succeeds. If the server cannot confirm, remain on the session screen, explain that sign out is not yet confirmed, and offer retry.

**API surface**:

This UI feature does not create server endpoints. The accepted Authentication and sessions feature must provide equivalent operations and validated responses before these actions are enabled.

| UI operation | Required auth service result | Key UI behavior |
|---|---|---|
| Sign in | Session created, email verification required, generic credential failure, rate limit, or network failure | Never distinguish unknown email from wrong password; direct unverified account to code entry |
| Create account | Verification challenge ID, masked email, six digit code length, expiry, and resend time | Do not expose whether the submitted address already belongs to an account; retain challenge ID in memory only |
| Sign in with unverified account | Verification challenge ID and masked email | Open verification without repeating account creation |
| Verify or resend code | Verified session or a generic invalid, expired, or rate limited result | Create session only after successful verification; respect server resend time and attempt limits |
| Request password reset | Generic accepted result, regardless of account existence | Show one neutral confirmation |
| Consume reset link | Valid reset state or generic invalid and expired link result | Consume token immediately, then remove it from route state; never log or persist it |
| Complete password reset | Success or generic invalid and expired link result | Return to sign in after success; do not create a session |
| List sessions | Current and other `SessionSummary` items | Show a clear empty state when only the current session exists |
| Revoke one or all other sessions | Server confirmation or an error | Require confirmation before submission; update only on success |
| Sign out current session | Server invalidation result | Clear local credentials and private state, then navigate to Discover. On timeout, stay signed in and offer retry rather than claiming success |

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Validate email and password fields | Required and format errors | Client form validation; password policy from server response or accepted auth contract |
| Show sign in result | Success, generic credential failure, verification required, rate limit, or network error | Auth service response mapped to safe user facing copy |
| Show email verification | Masked email, code length, expiry, resend availability | Verification challenge from auth service |
| Show recovery result | Generic confirmation text | Static UI copy; response must not reveal account existence |
| Show reset result | Success, invalid link, expired link, or service failure | Reset link validation and password reset response from auth service |
| Show session row | Device name, platform, current marker, signed in and last active times | Auth service `SessionSummary`; format UTC values in the device locale and timezone. Missing time says “Time unavailable” |
| Show revoke confirmation | Device identity or all other sessions scope | Selected `SessionSummary` values; current session excluded from revoke all |
| Restore after authentication | Pending protected route or Home | In memory navigation intent saved when auth was requested; clear it after use or sign out |
| Show public entry | Discover route | Existing Expo Router route `/(tabs)/discover` |

**Safe error and retry copy**:

| Operation and result | User facing copy | Field and action behavior |
|---|---|---|
| Sign in rejected | “Email or password is incorrect.” | Keep email, clear password, allow another attempt |
| Sign in rate limited | “Too many attempts. Try again in {retryAfter}.” | Disable submit until the server supplied retry time; retain email and clear password |
| Network or service unavailable | “We can’t reach the server. Check your connection and try again.” | Keep email; keep password only in current form memory for retry; clear it when leaving the screen |
| Account created or recovery requested | “If this email can be used, we’ll send the next steps.” | Same copy regardless of account existence |
| Verification code invalid or expired | “That code is invalid or expired. Try again or request a new code.” | Clear code, keep masked email; resend uses server supplied cooldown |
| Reset link invalid or expired | “This link is invalid or expired. Request a new reset link.” | Remove link token and offer Recover account; preserve email only when already in current app memory |
| Session list unavailable | “Couldn’t load sessions. Try again.” | Keep last validated rows in memory with a stale label; offer refresh |
| Remote revoke result unknown | “We couldn’t confirm that session was revoked. Refresh the list to check.” | Keep the row until a server read confirms its state |
| Current sign out unavailable | “Sign out isn’t confirmed yet. Check your connection and try again.” | Keep the current session and private state until server invalidation succeeds |

Error copy is generic where account existence or credential validity could otherwise be disclosed. `{retryAfter}` is formatted from the server response, not guessed by the client.

**Key invariants**:

- Auth screens never show the signed in tab bar.
- Discover stays public; protected screens and actions require server confirmed authentication.
- The client never decides that an account is verified, a password is valid, or a session is revoked without a server response.
- Login and recovery messages do not reveal whether an email is registered.
- Remote revocation is server side and does not sign out the current device unless the current session itself is ended.
- The session list contains no IP address, approximate location, bearer token, or refresh token.
- Session credentials are managed only by the auth service using the storage choice from the accepted auth design.
- An empty session list means there are no other sessions; the current session must still be present. If the server returns no current marker or more than one, hide revoke all, show the session list as unavailable, and offer refresh.
- Remote session actions never include the current session. Current sign out is complete only after server invalidation succeeds.
- Reset tokens and verification codes are removed from navigation state immediately and are never written to logs, analytics, or persistent storage.

**Security model**:

Sign in and account creation are public operations with server validation and rate limits. Session listing and revocation require the authenticated subject and are owner scoped. The client sends no owner identifier. Logout and revocation must invalidate sessions on the server and clear relevant local credentials and private data. The UI never logs passwords, verification codes, reset tokens, or session credentials.

**Critical test scenarios**:

- Signed out users can open Discover, while a protected action opens sign in and restores its route after verified sign in, verifying **AC-3**, **AC-6**, and **AC-9**.
- Sign in and account creation validate required fields and show service errors without exposing credentials, verifying **AC-2** and **AC-5**.
- New account verification accepts only the server validated single use code and returns to the pending destination after successful verification, verifying **AC-3**.
- Unknown and known emails receive the same recovery confirmation; valid reset returns to sign in and expired links offer a new request, verifying **AC-4** and **AC-5**.
- Session list shows the selected fields without network location data; missing current session marker blocks revoke actions; revoke one or all other sessions requires confirmation, verifying **AC-7** and **AC-8**.
- Current session sign out clears private local state after server invalidation; a timeout does not claim success. Server session expiry returns to sign in and preserves only an allowlisted pending route, verifying **AC-6**, **AC-8**, and **AC-9**.
- Android back from sign in returns to a public route, and successful sign in replaces auth history so Back does not reopen the sign in form, verifying **AC-6** and **AC-9**.
- Reset link opens the app route without retaining its token in route history; app relaunch during verification loses the in memory challenge and allows a fresh challenge through sign in, verifying **AC-3**, **AC-4**, and **AC-11**.
- Loading, empty, offline, rate limit, expired code, invalid link, and larger text states remain understandable and accessible, verifying **AC-10** and **AC-11**.

## Build plan

Use the project Tracer Bullet approach. The first usable path should create an account, verify it, establish a server session, and open a protected destination. Then add recovery and session management using the same accepted auth service.

1. Accept the Authentication and sessions contract for email and password, challenge handling, recovery links, route guards, session restoration, API errors, server invalidation, and secure credential storage before enabling real forms. Satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-8**, **AC-9**, and **AC-11**.
2. Add the auth route group, session hydration and route guard, then connect sign in, create account, and email verification to one protected route. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-9**, and **AC-10**.
3. Add recovery request and reset screens, app link ingestion, token removal from route history, and web fallback with the generic response behavior. Satisfies **AC-4**, **AC-5**, and **AC-11**.
4. Update the Settings account row, add the protected session list and revoke confirmations, and implement sign out and unknown result refresh behavior. Satisfies **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-10**, and **AC-11**.

**Implementation note (2026-12-10)**: steps 2–4 are built. Routes live in `src/app/(auth)/` plus `/auth/reset` (link landing) and `/sessions`; `src/features/auth/` owns the client, SecureStore-backed session storage (memory-only on web), hydration/refresh, and the route guard in `src/app/_layout.tsx`. The challenge ID, reset token, and pending destination stay in memory only; the guard is the single owner of the post-sign-in replace. Verified by 20 new logic tests (148 total), a 14-check live client smoke (`work/smoke-auth-client.ts`) against the local server, and a clean web export. Remaining: `/check verify`, on-device tap-through (needs a development build for SecureStore), and configuring a real mail provider + `AUTH_PUBLIC_BASE_URL` app-link association.

## Consequences

**Positive**:
- Account entry, recovery, verification, and session control each have a clear mobile route.
- New users can browse public market data before signing in.
- Session revocation and logout are presented as server controlled security actions.

**Negative / tradeoffs**:
- The UI cannot complete real account actions before the separate auth provider, API, and credential storage decisions are accepted and built.
- Password reset links require app link handling and a web fallback in the owning auth implementation.

**Neutral**:
- This screen feature adds no account or session database tables by itself.
- The status, paper preview, and alerts page groups requested alongside this work remain separate page plans.

## Follow-up

- [x] Design the Authentication and sessions service, including provider, password policy, verification and reset lifetimes, rate limits, API routes, refresh rotation, and secure device storage. (Spec [0017](0017-authentication-service.md), implemented 2026-12-10.)
- [x] Confirm app link and web fallback behavior for password reset links as part of auth implementation. (Landing route `/auth/reset` moves the token into memory and replaces immediately; the public host association itself is the next follow-up.)
- [ ] Decide whether multi factor or step up verification is needed for protected or live actions in the auth and live authorization designs.
- [ ] Configure the auth application host, reset URL association, app link handling, and web fallback.

## References

**Project sources**:
- `AGENTS.md`, Android first Expo app, Expo Router, mobile first implementation rules.
- `docs/scope/foundation.md`, Authentication and sessions acceptance intent, and public versus protected navigation.
- `docs/specs/0002-mobile-ui-foundation.md`, existing Obsidian shell and initial screen conventions.
- Current Settings and paper preview routes, existing shared screen and theme components.

**Practices & standards**:
- Avoid account enumeration in sign in and password recovery messages.
- Use single use, expiring password reset tokens and verify session invalidation on logout and remote revoke.

**Links**:
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- [OWASP Email Validation and Verification Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Email_Validation_and_Verification_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
