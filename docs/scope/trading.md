# Trading epic

## Slice 2: Configure and paper trade strategies

### 12. Strategy configuration · needs a decision · GA

Create versioned sniper, copy, take profit, stop loss, and trailing exit strategies with validated limits.

**Done when:** valid strategies are persisted, invalid limits are rejected, and a disabled strategy cannot create signals.

- [ ] Design strategy configuration (spec): `/architect strategy configuration`

### 13. Strategy state machine · needs a decision · GA

Persist discovery through scoring, approval, order, position, exit, close, and terminal failure states.

**Done when:** worker restart resumes known state and duplicate events cannot create duplicate orders.

- [ ] Design the strategy state machine (spec): `/architect strategy state machine`

### 14. Paper trading · in-progress · GA

Execute simulated buys and sells, produce fills, fees, cancels, and positions without reaching a signer or blockchain.

**Done when:** paper balances reconcile after fills and partial fills and paper mode submits no on-chain transaction.

- [x] Design paper trading (spec): `/architect paper trading` — spec [0018](../specs/0018-server-paper-trading.md) (2026-12-11) settles the server contract on top of spec 0006: lazy per-user Paper portfolio, idempotency-key orders priced from fresh bonding-curve reserves, fill plus ledger entries in one transaction, zero swap fee stated in v1, live routes fail closed. Build steps sequenced there. The on-device slice (wallet + FIFO ledger, no on-chain path) is built under #15/#33 and executes at the live bonding-curve spot estimate with a zero-fee model (spec [0016](../specs/0016-bonding-curve-pricing.md)).
- [x] Build server paper steps 1–3 (spec 0018): migration `0005_paper_trading.sql`, pure ledger derivation matching the device FIFO engine (`src/server/paper/ledger.ts`), order/cash service with one transaction per fill, and auth-gated routes (`/api/paper/account|orders|cash`) behind the shared rate limiter. Verified by 194 logic tests plus a 14-check live HTTP smoke (deposit/buy/sell, idempotent retries, 409 conflicts, 422 capacity rejections; `work/smoke-paper.ts`). Mobile wiring follow-up built 2026-12-11 (below under #15/#33): signed-in screens now execute and read on the server; signed-out use keeps the on-device path.

### 33. Paper order preview · in-progress · GA

Build the mobile paper only buy and sell flow, with exact amount entry, a quote review step, explicit confirmation, and server reported order results.

**Done when:** a trader can review a fresh quote, confirm only that quote, and see the authoritative paper order result without a live execution path or duplicate order.

**Spec**: [0012](../specs/0012-paper-order-preview.md)

- [x] Design Paper order preview (spec): `/architect Paper order preview`
- [ ] Build it: `/develop Paper order preview`
  - [ ] Add validated token context, public unavailable states, sign in handoff, and the paper only label (**AC-1**, **AC-2**, **AC-5**, **AC-11**). Token context, unavailable states, and the paper-only label are built; the sign-in handoff is wired (2026-12-11): signed-in use runs on the server paper account, signed-out use keeps the on-device account and the screen says so.
  - [ ] Add deliberate side selection and exact SOL or token amount forms with validated capacity (**AC-3**, **AC-4**, **AC-10**, **AC-11**). Deliberate Buy/Sell selection, exact SOL buy and token sell forms (decimals from the live price read), and wallet/position capacity are built; both sides block with an explicit reason until a spot price exists.
  - [x] Connect quote review, fee states, slippage, expiry, and reconfirmation rules (**AC-6**, **AC-7**, **AC-10**). Quote review, 60s expiry, and edit-discards-quote reconfirmation are built on the live spot estimate (spec 0016). The paper model states zero swap fee explicitly; real fees, price impact, and slippage remain #20. Update (2026-12-11, review majors fixed): Preview refetches the spot price so the quote is never born nearly expired, the review shows the expiry time and live countdown, and Confirm disables itself when the window lapses.
  - [x] Connect idempotent order confirmation, status recovery, and Paper Portfolio navigation (**AC-8**, **AC-9**, **AC-10**). Confirmation executes locally through the idempotent FIFO ledger and Paper Portfolio navigation is built; signed-in wiring to `POST /api/paper/orders` is built (2026-12-11, spec [0018](../specs/0018-server-paper-trading.md) follow-up): one idempotency key per quote, server fill copy from the response, 409/422/offline errors surfaced, quote kept for safe retry. Verified live in the web build (signed-in UI buy of 0.05 SOL at spot, zero fee stated, balance/position updated from the server); formal GA `/check verify` on a native/dev build remains open. Update (2026-12-11, review majors fixed): a lost response now shows an explicit outcome-unknown state that locks amount/side editing and keeps the original key pinned for a safe retry (the server dedupes by key before re-pricing); the cash key store is keyed by exact intent fingerprint; a quote is discarded if the sign-in state flips between Preview and Confirm.
- [ ] Verify it: `/check verify Paper order preview`
- [x] Test it: `/test Paper order preview` (device wallet and FIFO ledger logic in `tests/portfolio/wallet.test.ts` and `paper-ledger.test.ts`; signed-in server client coverage in `tests/paper/server-client.test.ts`; part of the 204 test logic suite; screen level GA verify still owed on a native/dev build)
- [x] Review it (fresh model): `/check review Paper order preview` (findings in `docs/reviews/2026-12-11-main-paper-wiring.md`; verdict Changes requested, 0 blockers, 3 majors; fresh subagent session, same harness model family, independence limited)
- [ ] Document it: `/document Paper order preview`

### 15. Portfolio and accounting · in-progress · assumed decision (spec 0006) · GA

Track paper and live lots, cost basis, realized P&L, unrealized P&L, exposure, and trade history.

**Done when:** repeated fills do not change a position twice and paper and live accounting stay visibly separate and reconcile.

- [x] Design portfolio accounting (spec): `/architect portfolio and accounting`
- [x] Build the mobile Portfolio shell (Paper/Live toggle, empty paper states, locked Live state).
- [x] Build the on-device paper wallet (deposit/withdraw, BigInt lamports) and FIFO paper ledger engine with idempotent fills; open positions and realized P&L now render in Portfolio.
- [x] Build the server paper ledger and routes (spec [0018](../specs/0018-server-paper-trading.md) steps 1–3, built 2026-12-11): portfolios/paper_orders/portfolio_ledger_entries (migration 0005), transactional FIFO ledger writer proven equal to the device engine in tests, and `/api/paper/*` routes. Live portfolio, wallet sync, and price-mark jobs from spec 0006 remain future steps; real fee/slippage realism still waits on #20.
- [x] Wire signed-in screens to the server paper account (2026-12-11): typed client + hook (`server-client.ts`, `use-server-paper.ts`), Portfolio server wallet/positions/activity with idempotent cash keys, paper-preview server confirm, Status activity from order history. Verified live in the web build through the real sign-in UI (deposit → buy → server-derived position/activity); signed-out on-device path unchanged. Update (2026-12-11): cash movements now appear in signed-in Activity via `GET /api/paper/cash` merged with orders (newest first, load-more paging on both), verified by live HTTP smoke.

Spec [0006](../specs/0006-portfolio-accounting.md) is In Progress. The UI shell, on-device ledger, server paper backend, and signed-in client wiring are done.
- [x] Build the read-only Live wallet slice (spec [0006](../specs/0006-portfolio-accounting.md) step 5, built 2026-12-11): migration `0007_live_wallet.sql` (sync state/cursors, `live_chain` ledger entries with `source_mint`, `portfolio_jobs`, `portfolio_audit_events`), pure transaction decoder + FIFO derive with known/unknown basis (`src/server/live/`), durable sync worker (finalized-only, lease/backoff, idempotent commits) wired in `scripts/serve.ts`, routes `PUT /api/portfolios/live/wallet`, `POST /api/portfolios/live/sync`, `GET /api/portfolios/live[/history]`, `DELETE /api/portfolios/live`, and the Live tab (address form, sync state, positions/history with unknown basis shown as unknown). One recorded deviation: valuation is on-demand spot price per positions read (unpriced when unsupported) instead of spec price-mark jobs. Live order submission still waits on #16/#21; live signing remains out of scope.

### 16. Risk engine · needs a decision · GA

Enforce position, exposure, daily loss, order size, slippage, concurrency, and strategy limits on the server.

**Done when:** every live mutation passes current policy and every rejection has a policy version and auditable reason.

- [ ] Design the risk engine (spec): `/architect risk engine`

### 17. Emergency stop · needs a decision · GA

Confirm scope, block live entries, stop pending strategy work, show status, and require fresh authorization to resume.

**Done when:** activation blocks new live orders immediately and the confirmation states exactly what will remain unchanged.

- [ ] Design emergency stop (spec): `/architect emergency stop`

## Slice 3: Add automation and live execution

### 18. Copy trading · needs a decision · GA

Copy selected wallet activity with fixed or proportional sizing, strict limits, and independent liquidity checks.

**Done when:** copied trades remain traceable to source events and always obey size, exposure, score, liquidity, and live mode rules.

- [ ] Design copy trading (spec): `/architect copy trading`

### 19. Sniper engine · needs a decision · GA

Enter qualifying launches only after authority, liquidity, holder, metadata, simulation, strategy, and risk checks pass.

**Done when:** duplicate launch events create no duplicate entry and assisted or autonomous approval is enforced as configured.

- [ ] Design the sniper engine (spec): `/architect sniper engine`

### 20. PumpSwap routing · needs a decision

Discover PumpSwap pools, build validated quotes, and treat Jupiter as routing support rather than the source of truth.

**Done when:** a quote names its route and slippage and a failed or mismatched quote produces a safe rejection.

- [ ] Design PumpSwap routing (spec): `/architect PumpSwap routing`
- [x] Bonding-curve spot quote slice: live virtual-reserve spot price endpoint + paper estimates (spec [0016](../specs/0016-bonding-curve-pricing.md)). Pool discovery, route naming, fees, and slippage are still undecided.

### 21. Signer and live execution · needs a decision · GA

Use an isolated signer, simulate transactions, confirm live authorization, submit with idempotency, and reconcile on-chain results.

**Done when:** live mode is off by default, every order reaches a reconciled terminal state, and a signer cannot bypass risk approval.

- [x] Design signer and live execution (spec): [spec 0021](../specs/0021-assisted-live-trading.md) scopes the tracer bullet to server prepared unsigned transactions signed on device, with no key custody.
- [x] Build assisted live trading tracer bullet (2026-12-13): Jupiter and PumpPortal unsigned order routes behind auth, rate limits, and a risk gate with emergency stop (`LIVE_TRADING_ENABLED` off by default); client contracts, Mobile Wallet Adapter sign and send helper, and manual live trade screen. Reviewed 2026-12-13 (see `docs/reviews/`); the pump risk amount and pair fix landed with it.
- [x] Add reconciliation of submitted signatures to terminal on-chain states (2026-12-13): signature recording route, `live_orders` storage (migration 0009), and a status polling worker (submitted, confirmed, failed, unknown after 24h unseen). Pending verification against a live database.
- [ ] Verify signing on a native development build (Expo Go cannot run Mobile Wallet Adapter).
