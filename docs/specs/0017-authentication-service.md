# 0017. Authentication and sessions service

**Date**: 2026-12-10
**Status**: Implemented (service, 2026-12-10); mobile screens (#31, spec 0010) shipped 2026-12-10

## Summary

Self-hosted email-and-password authentication for Pump Pilot: accounts with verified email (6-digit code), opaque access tokens with rotating refresh tokens, server-side session list/revocation, and single-use password reset links. This is the service contract that the sign-in screens (spec 0010, feature #31) and protected features (#32 Activity, #34 alerts, server portfolio) consume. No external identity provider is used, so the $0 development phase needs no third-party credentials.

## Context

Spec 0010 fixed the mobile contract: email and password, mandatory email verification before protected access, generic credential/recovery responses, session review and revocation in Settings, Discover public. It explicitly left provider, password policy, lifetimes, and API shape to this feature (#5). Wallet-signature sign-in was considered and rejected there (Option 3): account access must not depend on wallet availability.

Server secrets stay server-side. Passwords are hashed with scrypt (Node `node:crypto`, no new dependency). Tokens are opaque random values; only SHA-256 hashes are stored, so a database leak does not yield usable sessions. Email delivery sits behind a small mailer interface: a real provider plugs in later; for local development an explicit opt-in dev outbox (`AUTH_DEV_OUTBOX_PATH`) captures messages to a gitignored file so flows can be exercised end to end. Without a configured mailer, flows that must send email fail closed with a generic 503.

## Requirements

- **AC-1**: `POST /api/auth/register` creates an unverified account and a 6-digit verification challenge (10-minute expiry, max 5 attempts, 60s resend cooldown) and emails the code. The response includes the opaque challenge ID, masked email, code length, expiry, and resend time. If the email already belongs to an account, the response is the generic accepted shape with no challenge and no session (the existing owner receives an informational email); account existence is never revealed to the requester.
- **AC-2**: `POST /api/auth/verify-email` accepts challenge ID + code and, on success, marks the email verified, consumes the challenge, and creates a session (access + refresh tokens). `POST /api/auth/resend-verification` issues a fresh challenge respecting the cooldown. Invalid/expired codes return one generic error.
- **AC-3**: `POST /api/auth/sign-in` returns generic 401 for unknown email and wrong password alike. Correct credentials on an unverified account return a fresh verification challenge (HTTP 200 discriminator) instead of a session. Correct credentials on a verified account create a session.
- **AC-4**: Sessions are device rows (device name/platform supplied by the client, timestamps, no IP/location). Access tokens expire after 15 minutes; refresh tokens after 30 days and rotate on every use. Presenting a previously rotated refresh token revokes the session (reuse detection). `POST /api/auth/refresh` is the only rotation path.
- **AC-5**: `GET /api/auth/sessions` lists the caller's sessions (current flagged, never any token material). `DELETE /api/auth/sessions/:id` revokes one other session. `POST /api/auth/sessions/revoke-others` revokes all except the current. `POST /api/auth/sign-out` revokes the current session. Revoked/expired sessions are rejected immediately by every authenticated route.
- **AC-6**: `POST /api/auth/password-reset/request` always returns the same generic 200; when the account exists it emails a single-use reset token (30-minute expiry). `POST /api/auth/password-reset/consume` reports valid/invalid/expired without consuming. `POST /api/auth/password-reset/complete` sets the new password, consumes the token, and revokes **all** of the user's sessions. Success does not create a session (spec 0010 AC-4).
- **AC-7**: Password policy is server-side: 8–128 characters, stored only as scrypt hashes with per-password salts, verified in constant time. Credential endpoints are rate limited per caller; repeated wrong verification codes are bounded by the attempt limit. Passwords, codes, and tokens are never logged or returned.
- **AC-8**: The client-facing shapes live in `src/features/auth/contracts.ts` (zod) and mirror spec 0010's `SessionSummary` / `VerificationChallenge` view values. Mobile screens and secure storage are feature #31 and consume this contract unchanged.

## API surface

| Route | Auth | Result |
|---|---|---|
| `POST /api/auth/register` | public | challenge, or generic accepted for existing emails |
| `POST /api/auth/verify-email` | public | session tokens on valid code |
| `POST /api/auth/resend-verification` | public | fresh challenge resend time |
| `POST /api/auth/sign-in` | public | session tokens, verification challenge, or generic 401 |
| `POST /api/auth/refresh` | refresh token | rotated token pair |
| `POST /api/auth/sign-out` | access token | current session revoked |
| `GET /api/auth/sessions` | access token | session summaries |
| `DELETE /api/auth/sessions/:id` | access token | one other session revoked |
| `POST /api/auth/sessions/revoke-others` | access token | all other sessions revoked |
| `POST /api/auth/password-reset/request` | public | generic 200 always |
| `POST /api/auth/password-reset/consume` | public | valid / invalid / expired |
| `POST /api/auth/password-reset/complete` | reset token | password changed, all sessions revoked |

Errors use the house shape `{ error: { code, message } }` with 400 validation, 401 generic credential/session failures, 429 rate limiting, and 503 email/data-layer failures.

## Decision

Self-hosted auth with scrypt and opaque rotating tokens instead of an external provider (Auth0/Clerk/etc.) or hand-rolled JWTs: no third-party credentials or per-user cost in the $0 phase, no JWT key-management surface, and server-side revocation is exact because every access token resolves to a session row. The mailer interface keeps a future provider (Resend/SMTP) a drop-in change.

## Follow-up

- [ ] Build the #31 screens against this contract (auth route group, secure token storage, route guards), then wire Status Activity (#32) and alerts (#34) behind `authenticateAccess`.
- [ ] Configure a real email provider and `AUTH_PUBLIC_BASE_URL` for reset links; remove reliance on the dev outbox outside local development.
- [ ] Decide MFA/step-up needs before live trading (#21).
