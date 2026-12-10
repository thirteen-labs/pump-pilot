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

### 14. Paper trading · needs a decision · GA

Execute simulated buys and sells, produce fills, fees, cancels, and positions without reaching a signer or blockchain.

**Done when:** paper balances reconcile after fills and partial fills and paper mode submits no on-chain transaction.

- [ ] Design paper trading (spec): `/architect paper trading` — server design still owed; the on-device slice (wallet + FIFO ledger, no on-chain path) is built under #15/#33 and now executes at the live bonding-curve spot estimate with a zero-fee model (spec [0016](../specs/0016-bonding-curve-pricing.md)).

### 33. Paper order preview · in-progress · GA

Build the mobile paper only buy and sell flow, with exact amount entry, a quote review step, explicit confirmation, and server reported order results.

**Done when:** a trader can review a fresh quote, confirm only that quote, and see the authoritative paper order result without a live execution path or duplicate order.

**Spec**: [0012](../specs/0012-paper-order-preview.md)

- [x] Design Paper order preview (spec): `/architect Paper order preview`
- [ ] Build it: `/develop Paper order preview`
  - [ ] Add validated token context, public unavailable states, sign in handoff, and the paper only label (**AC-1**, **AC-2**, **AC-5**, **AC-11**). Token context, unavailable states, and the paper-only label are built; sign-in handoff waits on authentication (#5) — the on-device paper account needs no account.
  - [ ] Add deliberate side selection and exact SOL or token amount forms with validated capacity (**AC-3**, **AC-4**, **AC-10**, **AC-11**). Deliberate Buy/Sell selection, exact SOL buy and token sell forms (decimals from the live price read), and wallet/position capacity are built; both sides block with an explicit reason until a spot price exists.
  - [ ] Connect quote review, fee states, slippage, expiry, and reconfirmation rules (**AC-6**, **AC-7**, **AC-10**). Quote review, 60s expiry, and edit-discards-quote reconfirmation are built on the live spot estimate (spec 0016). The paper model states zero swap fee explicitly; real fees, price impact, and slippage remain #20.
  - [ ] Connect idempotent order confirmation, status recovery, and Paper Portfolio navigation (**AC-8**, **AC-9**, **AC-10**). Confirmation executes locally through the idempotent FIFO ledger and Paper Portfolio navigation is built; server-reported order results and recovery still wait on the server paper design (#14) and authentication (#5).
- [ ] Verify it: `/check verify Paper order preview`
- [ ] Test it: `/test Paper order preview`
- [ ] Review it (fresh model): `/check review Paper order preview`
- [ ] Document it: `/document Paper order preview`

### 15. Portfolio and accounting · planned · assumed decision (spec 0006) · GA

Track paper and live lots, cost basis, realized P&L, unrealized P&L, exposure, and trade history.

**Done when:** repeated fills do not change a position twice and paper and live accounting stay visibly separate and reconcile.

- [x] Design portfolio accounting (spec): `/architect portfolio and accounting`
- [x] Build the mobile Portfolio shell (Paper/Live toggle, empty paper states, locked Live state).
- [x] Build the on-device paper wallet (deposit/withdraw, BigInt lamports) and FIFO paper ledger engine with idempotent fills; open positions and realized P&L now render in Portfolio.
- [ ] Build the server ledger, routes, and worker. Blocked on authentication (#5); spot pricing now exists on-device (spec 0016), but the server ledger still needs the #14 design and the #20 fee/slippage model.

Spec [0006](../specs/0006-portfolio-accounting.md) is Proposed. The UI shell is done; the backend still waits on the authentication (5) and paper trading (14) decisions, and routes must fail closed until authentication exists.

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

- [ ] Design signer and live execution (spec): `/architect signer and live execution`
