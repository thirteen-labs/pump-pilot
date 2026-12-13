# Portfolio (paper account, Live wallet tracking, assisted live trading)

## Overview

This area owns the client side of portfolio state: the on-device paper FIFO engine, typed calls to the server paper and Live tracking routes, and the Mobile Wallet Adapter sign-and-send helper for assisted live orders. Screens never see access tokens; hooks supply the token from auth state. Amounts are exact integer decimal strings end to end, never JSON numbers for money.

## Key files

| File | Owns |
|---|---|
| `contracts.ts` | Zod schemas shared by client and server (paper account/orders/cash, Live tracking, live order create/result) |
| `server-client.ts` | Pure typed calls to paper and Live tracking routes plus error-copy mappers (`paperApiErrorMessage`, `liveApiErrorMessage`, `liveOrderApiErrorMessage`) |
| `live-execution.ts` | Mobile Wallet Adapter connect/sign-and-send: `connectLiveWallet`, `executeLiveOrder`, `executePumpLiveOrder`, transaction (de)serialization with a legacy fallback |
| `paper-ledger.ts` | On-device FIFO paper ledger mirroring the server derivation |
| `wallet.ts` and `wallet-storage.ts` | Paper wallet amounts and persistence |
| `mode.ts` | Paper/Live mode derivation |
| `use-server-paper.ts`, `use-live-portfolio.ts`, `use-paper-wallet.ts`, `use-paper-account.ts` | React state/hooks, session-scoped query keys, and mutation invalidation |

## Conventions

- Screens never touch tokens or storage directly. `server-client.ts` takes the access token as a plain argument supplied by the hook from auth state. Pure modules here (`server-client.ts`, `contracts.ts`) use relative imports so Vitest and tsx smokes can load them. Keep the `@/` alias out of these files.
- All HTTP goes through `src/services/data-api.ts` (`requestJson` for reads, `requestJsonCommand` single-attempt for mutations). The Mobile Wallet Adapter signing path is the named exception: `transact`/`signAndSendTransactions` from `@solana-mobile/mobile-wallet-adapter-protocol(-web3js)`.
- Amounts use exact decimal strings and BigInt lamports. No float math on balances, prices, or order sizes. Unknown cost basis stays `null`, never a fabricated zero.
- Paper mutations are idempotent by client key. The key stays pinned to its intent and is reused on a direct retry; an ambiguous failure (network/timeout/unusable reply) shows an outcome-unknown state and blocks minting a fresh key until the server outcome resolves. The cash key store is keyed by exact intent fingerprint so revisiting an intent reuses its original key.
- Live order error mapping lives in `liveOrderApiErrorMessage`: session expiry, rate limiting with server `Retry-After`, offline copy, and dedicated lines for `LIVE_TRADING_DISABLED`, `LIVE_EMERGENCY_STOP`, `LIVE_ORDER_UNAVAILABLE`, and `LIVE_UNAVAILABLE`. Domain rejections (4xx) pass server copy through; transport and server failures collapse to safe generic lines.
- `@solana/web3.js` is pinned to v1.99.x to match the Mobile Wallet Adapter peer dependency. Live signing needs a native development build; Expo Go cannot run it.
- Server-prepared transactions may be versioned (v0) or legacy. Deserialization tries `VersionedTransaction` first and falls back to `Transaction.from` so a provider form mismatch does not block signing.

## Gotchas

- A server paper account caches by session id; signing in as a different user must invalidate rather than reuse the prior cache. Session expiry clears the query cache through the provider callback wired in the root layout.
- Live tracking mutations (`setWallet`, `requestSync`, `deleteLivePortfolio`) must invalidate both Live query keys or the screen keeps showing the pre-mutation state.

## Related specs

- [0018](../../../docs/specs/0018-server-paper-trading.md): server paper trading
- [0006](../../../docs/specs/0006-portfolio-accounting.md): portfolio accounting and Live wallet tracking
- [0021](../../../docs/specs/0021-assisted-live-trading.md): assisted live trading (tracer bullet)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
