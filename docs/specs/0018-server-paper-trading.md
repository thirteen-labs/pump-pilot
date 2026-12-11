# 0018. Server paper trading

**Date**: 2026-12-11
**Status**: In Progress

## Summary

You get a server side paper account per signed in user. The server prices each paper order from the live bonding curve spot estimate, writes the fill and its ledger entries in one database transaction, and serves positions and history from that ledger. The mobile paper preview and portfolio screens keep working on device until they are wired to these routes, then the server becomes the source of truth for signed in users. Nothing is signed and no transaction reaches the chain.

## Context

Spec 0006 already decided the accounting shape: one immutable ledger, separate Paper and Live portfolios, FIFO cost basis, idempotent source keys with fingerprint checks. Its premise note said portfolio routes must stay closed until authentication exists. Authentication has since shipped (features #5 and #31, spec 0017), so that blocker is gone.

What spec 0006 deliberately left open is the paper fill contract: who creates fills, how the price is picked, what the client sends, and how retries behave. The on device slice (features #15 and #33) proved the local model already: a wallet with deposit and withdrawal, a FIFO ledger with idempotent fills, spot estimates from spec 0016, and an explicit zero swap fee. This spec moves that exact model to the server so balances survive devices, reconcile in one place, and can feed the dashboard (#22) and the status activity feed (#32).

## Requirements

- **AC1**: Each authenticated user has at most one Paper portfolio, created lazily on first read or mutation. Paper routes require a session and take ownership only from the session. Live mode routes fail closed with `503 PORTFOLIO_UNAVAILABLE` until the live decisions land.
- **AC2**: `POST /api/paper/orders` accepts a client generated idempotency key, a mint, a side, and exactly one exact amount (SOL lamports for a buy, token atomic units for a sell). The server reads fresh bonding curve reserves, rejects graduated or unpriceable tokens with an explicit reason, computes the token quantity or SOL proceeds with integer math, and commits the order, the fill, and the ledger entries in one transaction.
- **AC3**: A retry with the same idempotency key and identical values returns the original order result without changing balances or positions. The same key with different values returns `409 PAPER_ORDER_CONFLICT` and writes nothing.
- **AC4**: Cash moves through ledger entries only. `POST /api/paper/cash` records a deposit or withdrawal of exact lamports against the paper portfolio with its own idempotency key. Withdrawals cannot take the cash balance negative. There is no stored balance column to drift from the ledger; cash and positions derive from entries.
- **AC5**: Positions, cost basis, and realized profit or loss derive from the ledger with the same FIFO rules as the device ledger in `src/features/portfolio/paper-ledger.ts`. Swap fees affect basis and proceeds. Version one charges zero swap fee and says so in every quote and fill response, because real fees and slippage belong to feature #20.
- **AC6**: `GET /api/paper/account` returns cash balance, positions with cost basis and realized profit or loss, and `GET /api/paper/orders` returns paginated order history. Cursor paging follows the existing token feed conventions. Empty reads return HTTP 200 with empty lists.
- **AC7**: Paper execution never signs, submits, or simulates an on chain transaction. The server imports no signer code. A buy larger than the cash balance, or a sell larger than the held position, is rejected with an explicit reason and writes nothing.
- **AC8**: Every paper route is covered by the shared per caller rate limiter and the standard error envelope. Test coverage proves fill atomicity, retry behavior, FIFO results equal to the device engine on the same fills, and cross user isolation.

## Decision

Build on spec 0006 Option 2 without reopening it. Concretely:

- Tables (migration after `0003_auth.sql`): `portfolios` (id, owner user id from the users table, mode, timestamps, unique per owner and mode), `paper_orders` (id, portfolio id, idempotency key unique per portfolio, side, mint, amounts, spot price observed, status), `portfolio_ledger_entries` following the 0006 sketch (source kind, source key, activity type, mint, decimals, signed quantity, SOL value, swap fee, occurred at). Positions and balances stay derived, never stored.
- The fill contract mirrors the device `PaperFill` shape field for field (mint, side, token quantity atomic, token decimals, gross SOL, swap fee, occurred at) plus the order idempotency key as the ledger source key. The fingerprint is a hash of those values, matching the device duplicate rules.
- Price source is the spec 0016 bonding curve spot read inside the order request, rate limited like the price endpoint. The fill records the reserves observed so history stays explainable.
- Server code lives in `src/server/paper/` (service plus ledger writer) behind thin routes in `src/app/api/paper/**`, reusing `requireSession` from the auth http helpers and the token bucket limiter. Shared Zod contracts live in `src/features/portfolio/contracts.ts` once the routes exist.
- Client wiring is a later build step: the preview screen keeps its device path for signed out use, and signed in use switches to the server order endpoint with the same quote review. This spec covers the server contract only.

## Build plan

Tracer Bullet order, following spec 0006 steps 2 and 3 scoped to Paper:

1. Migration plus schema for portfolios, paper orders, and ledger entries. Ledger writer with source key and fingerprint checks, unit tested against the device FIFO engine outputs.
2. Order and cash services: spot read, integer conversion, balance and position capacity checks, one transaction per fill.
3. Routes: account read, order create and list, cash movements. Session guard, rate limiting, error envelope.
4. Verify with logic tests and a live smoke against the local database, then wire the mobile screens in a follow up (features #15 and #33 completion).

## Consequences

Paper balances become durable and multi device, and #22 dashboard plus #32 activity gain a real data source. The cost is a second execution path until the screens switch over, so the device path stays explicitly labeled on device only. Zero fee fills are a stated simplification, not realism, until #20 lands.

## Follow-up

- [x] Build steps 1 to 3 above (2026-12-11): migration `0005_paper_trading.sql`, pure ledger derivation proven equal to the device FIFO engine in `tests/paper/server-ledger.test.ts`, transactional order/cash service, and the `/api/paper/*` routes. Verified by the logic suite plus a 14-check live HTTP smoke (`work/smoke-paper.ts`: deposit/buy/sell, idempotent retries, 409 conflicts, 422 capacity rejections, cursor validation).
- [x] Rewire `paper-preview.tsx` and the portfolio tab for signed in users to the server endpoints (features #15/#33 completion); signed out use keeps the on-device path. Built 2026-12-11: typed client + hook (`src/features/portfolio/server-client.ts`, `use-server-paper.ts`) with per-quote/per-intent idempotency keys; signed-in confirm posts to `POST /api/paper/orders` and shows the server fill, portfolio reads account/orders and moves cash via `POST /api/paper/cash`, and the Status Activity feed reads server order history. Verified live in the web build (UI sign-in → deposit 1 SOL → 0.05 SOL spot-priced buy → server positions/activity), 204 logic tests green. Remaining: formal GA `/check verify` on a native/dev build.
- [ ] Real swap fees, slippage, and price impact from feature #20 replace the zero fee model.
- [ ] Partial fills: the contract allows many fills per order; version one writes exactly one fill per order.
- [ ] Live portfolio and wallet sync stay closed until features #16 and #21 are designed.
