# Assisted live trading (tracer bullet)

## Goal

Prove one real live trade path without custody of user keys. The server prepares an unsigned Solana transaction through an external swap builder. The user signs it with a mobile wallet. The server records and reconciles the result.

## Scope for the first slice

- Live mode stays off by default.
- Manual trades only. No automation, sniper, or copy trading yet.
- Graduated/DEX tokens first through Jupiter.
- Pump.fun bonding-curve tokens are a later slice because they need a Pump-specific builder.
- No private keys are sent to any third party.

## Planned steps

1. Add a server module that calls Jupiter `/swap/v2/order` and returns the unsigned transaction.
2. Add `POST /api/live/order` behind auth and a rate limiter.
3. Validate mint, amount, and taker address with Zod.
4. Add client contracts and a fetcher later.
5. Add Mobile Wallet Adapter signing on the client later. Done.
6. Add reconciliation and audit events later. Audit events done; reconciliation done (see Implemented so far).

## Security rules

- The server never stores user private keys.
- The server checks risk policy before returning an unsigned transaction.
- Every live mutation is auditable.
- Emergency stop must block new live orders.

## Implemented so far

- `POST /api/live/order` behind auth and a rate limiter.
- `LIVE_TRADING_ENABLED` defaults to `false`.
- Jupiter unsigned transaction preparation.
- Client contract, fetcher, and Mobile Wallet Adapter sign-and-send helper.
- Risk policy gate on `POST /api/live/order`: emergency stop flag (`LIVE_TRADING_EMERGENCY_STOP`) and invalid pair/amount checks. Policy version `live-risk-v1`.
- Structured audit logs for rejected and prepared live orders (event names only; no taker address).
- Client helper `connectLiveWallet` to obtain a taker address from the device wallet.
- Client error mapper `liveOrderApiErrorMessage`.
- Manual live trade screen `src/app/live-trade.tsx` using `connectLiveWallet` and `executeLiveOrder`/`executePumpLiveOrder`, routing non-graduated tokens through the Pump builder and graduated tokens through Jupiter.
- Pump.fun bonding-curve builder `src/server/live/pump.ts` via PumpPortal local trade API (unsigned transaction; 0.5% fee), route `POST /api/live/pump-order`.
- `@solana/web3.js` aligned to v1.99.x to match the Mobile Wallet Adapter peer dependency.
- Pending: verify signing on a native development build (Expo Go cannot run MWA).
- Client transaction deserialization now falls back from a versioned transaction to a legacy transaction before MWA signing, and PumpPortal `denominatedInSol` is sent in its documented string form.
- Reconciliation (2026-12-13): after the wallet sends, the client reports the signature to `POST /api/live/result` (best effort; idempotent per signature, owner scoped), `live_orders` (migration 0009) records it, and a worker polls `getSignatureStatuses` every 15s until the order is `confirmed`, `failed`, or `unknown` (unseen after 24h). Recording stays available while new orders are paused. `GET /api/live/orders` lists the caller's orders.
- Review fix (2026-12-13): the pump route now passes the real mint pair and amount to the risk gate, and amount positivity is checked on the exact decimal string with no float math.