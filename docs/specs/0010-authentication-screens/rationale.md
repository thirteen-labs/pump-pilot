# 0010. Sign in and session screens, decision record

Build spec: [index.md](index.md) · Verify steps: [verify.md](verify.md)

## Context

The app has no sign in or session routes. Settings currently says authentication is not configured, and the mobile shell has no account guard. The product scope calls for sign up, sign in, session recovery, remote session removal, and sign out, but the authentication provider, API contract, and token handling have not been designed.

This work is limited to the mobile screen contract. It does not select an authentication provider, implement password rules, or store credentials. Public Discover remains usable while protected account and trading actions require a valid session.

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
