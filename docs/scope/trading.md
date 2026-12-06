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

- [ ] Design paper trading (spec): `/architect paper trading`

### 15. Portfolio and accounting · needs a decision · GA

Track paper and live lots, cost basis, realized P&L, unrealized P&L, exposure, and trade history.

**Done when:** repeated fills do not change a position twice and paper and live accounting stay visibly separate and reconcile.

- [ ] Design portfolio accounting (spec): `/architect portfolio and accounting`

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

### 21. Signer and live execution · needs a decision · GA

Use an isolated signer, simulate transactions, confirm live authorization, submit with idempotency, and reconcile on-chain results.

**Done when:** live mode is off by default, every order reaches a reconciled terminal state, and a signer cannot bypass risk approval.

- [ ] Design signer and live execution (spec): `/architect signer and live execution`
