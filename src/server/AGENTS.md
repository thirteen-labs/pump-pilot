# Server (API services, auth service, market worker)

## Overview

This folder holds all server only code behind the Expo Router API handlers in `src/app/api/**`. It includes the self hosted auth service, the market discovery worker and its Solana RPC client, database access, status probes, and rate limiting. Client code never imports from here.

## Key files

| File | Owns |
|---|---|
| `config.ts` | Zod validated server environment (`readServerConfig`) |
| `database/client.ts` and `database/schema.ts` | Postgres client and Drizzle schema |
| `logging.ts` | Structured log events and safe error text |
| `auth/service.ts` | Auth business rules and token lifetimes |
| `auth/http.ts` | Shared route plumbing: context, body parsing, session guard, errors |
| `auth/password.ts` | scrypt password hashing |
| `auth/tokens.ts` | Opaque token hashing with timing safe compare |
| `auth/mailer.ts` | Mailer interface, dev outbox, and fail closed default |
| `market/worker.ts` | Poll loop over injected RPC and repository interfaces |
| `market/repository.ts` | Market queries over Postgres |
| `market/solana-rpc.ts` | Solana JSON RPC client with injectable fetch |
| `market/pricing.ts`, `pump-pda.ts`, `pump-events.ts` | Pure pricing and Pump.fun decoding helpers |
| `status/probes.ts` and `status/rate-limit.ts` | Health probes and the token bucket limiter |

## Conventions

- Boundary rule: only `src/app/api/**` handlers and `scripts/**` may import this folder. Shared Zod contracts in `src/features/*/contracts.ts` are imported by server code for request parsing and response validation.
- Route files stay thin. Auth routes share the helpers in `auth/http.ts` (`getAuthContext`, `parseBody`, `authError`, `requireSession`). Put business rules in service modules, not in handlers.
- Store token hashes only, never raw tokens. Passwords use scrypt. Access tokens last 15 minutes; refresh tokens rotate with a 30 day life, and reuse of a rotated refresh token revokes the session.
- Generic responses are a security rule: sign in failures and password reset requests keep identical shapes whether or not the account exists. Do not add distinguishing fields or timing shortcuts.
- Rate limiting uses the token bucket in `status/rate-limit.ts`. Auth routes use burst 10 and refill 10 per minute per caller. The caller key comes from `x-forwarded-for` or `local`, so a public deployment must sit behind a trusted proxy that sets that header, or all callers share one bucket.
- Email sits behind the mailer interface in `auth/mailer.ts`. The dev outbox (`AUTH_DEV_OUTBOX_PATH`) writes gitignored JSONL and must never be set in production. With no mailer configured, flows that must send email fail closed with a generic 503.
- The market worker depends on injected `MarketRpc` and `MarketRepository` interfaces, and pure transforms stay pure so tests can use fakes. Each successful poll writes a checkpoint heartbeat.
- Environment is validated in `config.ts`. Required: `DATABASE_URL`, `SOLANA_RPC_HTTP_URL`. Optional: `AUTH_PUBLIC_BASE_URL`, `AUTH_DEV_OUTBOX_PATH`, `PORT`, `MARKET_POLL_INTERVAL_MS`.
- To add a migration, add the SQL file under `drizzle/` and append its filename to the ordered list in `scripts/migrate.ts`.
- Money and chain amounts use BigInt lamports and decimal strings. No float math on balances or prices.

## Gotchas

- Run `npm run server:build` after route changes and before `npm run server:start`, since the server hosts the built output in `dist/`.
- The token price endpoint costs two RPC calls per check and is rate limited (burst 10, refill 30 per minute). Keep a limiter on any new endpoint with a similar per call cost.
- The market worker needs the checkpoint row to report healthy. A missing checkpoint means unknown health, not down health; keep the probe states distinct.

## Related specs

- [0017](../../../docs/specs/0017-authentication-service.md): authentication service
- [0016](../../../docs/specs/0016-bonding-curve-pricing.md): bonding curve pricing
- [0015](../../../docs/specs/0015-token-discovery-signals.md): token discovery signals
- [0011](../../../docs/specs/0011-status-center.md): status center
- [0014](../../../docs/specs/0014-data-retrieval-api/index.md): data retrieval API

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
