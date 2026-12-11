# Auth client (sign in screens and session state)

## Overview

This area owns the mobile side of authentication: typed calls to the auth service, session storage, hydration and token refresh, and the in memory state the route guard needs. The screens in `src/app/(auth)/`, the reset landing in `src/app/auth/reset.tsx`, and the guarded `src/app/sessions.tsx` screen are thin views over this code. The server contract lives in spec 0017; the screen behavior contract lives in spec 0010.

## Key files

| File | Owns |
|---|---|
| `contracts.ts` | Zod schemas shared by client and server |
| `client.ts` | Typed auth calls and user facing error copy |
| `auth-provider.tsx` | Session state, hydration, refresh, expiry, in memory challenge and reset state |
| `session-storage.ts` | Stored record shape and expiry checks (60 second skew) |
| `secure-session-storage.ts` | SecureStore storage on native, memory fallback on web |
| `navigation.ts` | Pending destination allowlist |
| `device.ts` | OS provided device name for session rows |

## Conventions

- Screens never touch tokens or storage directly. They use the provider state and the helpers in `client.ts`.
- The session record is stored only through `secure-session-storage.ts`: SecureStore key `pump-pilot.auth.session.v1` on native, memory only on web or when SecureStore is unavailable. Never use AsyncStorage or localStorage for tokens.
- Challenge id, reset token, and pending destination live in memory only. Never put them in route params, navigation labels, or logs. The reset landing (`src/app/auth/reset.tsx`) moves the token into memory and replaces the route right away so the token leaves the address bar.
- Pending destinations are allowlist only (`navigation.ts`) and are cleared after use and on sign out. The root `AuthGuard` in `src/app/_layout.tsx` owns the post sign in redirect; screens must not consume the pending destination themselves.
- Only `/sessions` is guarded. Tabs and Discover stay public. Signed in users who open auth entry screens (except reset password) are sent to the pending destination or Home.
- Every mutation uses the single attempt commands in `src/services/data-api.ts` (`requestJsonCommand`, `requestNoContent`). Never retry a sign in, verify, refresh, revoke, or reset call.
- Refresh is single flight and proactive, driven by the 60 second skew in `session-storage.ts`. When a session ends, stored state is cleared and the query cache is cleared through the provider callback wired in the root layout. When a new session begins (new session id, not a token refresh), the provider's `onSessionEstablished` callback invalidates all queries so every mounted screen refetches; the decision rule lives in `session-refresh.ts`.
- Error copy mapping lives in `client.ts` per the spec 0010 table. Server validation copy passes through on purpose. Generic credential copy never reveals whether an account exists.
- Pure modules here (`client.ts`, `session-storage.ts`, `navigation.ts`) use relative imports so Vitest and tsx smokes can load them. Keep the `@/` alias out of these files.
- Device names come from `device.ts` and are the OS provided name only. No IP address or location capture anywhere in this area.

## Gotchas

- Explicit sign out sets a one shot suppression flag so the guard does not pend `/sessions` again after a deliberate sign out from that screen. Do not remove it without retesting the whole guard flow.
- The web build keeps the session in memory only by design, so a web reload signs you out. Native persistence needs a development build; Expo Go cannot prove SecureStore behavior.
- If the server revokes a session (for example rotated refresh token reuse, spec 0017), the client treats the invalid session error as signed out and clears local state.

## Agent skills

- [add-expo-secure-store-keystore](.agents/skills/add-expo-secure-store-keystore/): `khadinakbarlabs/expo-mobile-app-builder`, expo-secure-store on Android Keystore for auth tokens and secrets (SDK 58 currency unconfirmed).

## Related specs

- [0010](../../../docs/specs/0010-authentication-screens/index.md): sign in and session screens
- [0017](../../../docs/specs/0017-authentication-service.md): authentication service

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
