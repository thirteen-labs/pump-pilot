### PumpPilot AI — Implementation-ready technical specification

**Architecture finalized** · Android-first · Cloud execution

Project: PumpPilot AI
Category: Autonomous Solana trading and intelligence platform
Primary market: Pump.fun and PumpSwap
Interface: Installable Progressive Web App (PWA)
Execution: Native Solana transaction engine
Hosting: Cloud, continuously running
Control device: Android phone
Trading mode: Hybrid AI — token discovery, wallet intelligence, launch sniping, copy trading and automated position management.

The central architectural decision is that PumpPilot AI owns the trading logic and execution engine. GMGN, Trojan and Axiom are optional intelligence and research integrations, not dependencies that control the entire application.

This is important: if one provider changes its API, restricts access or goes offline, PumpPilot should continue operating using its own market-data and execution infrastructure.

### 1. Product definition

PumpPilot AI will have five major responsibilities:

* Discover promising new Solana tokens.

* Evaluate token safety, market activity and wallet intelligence.

* Generate and validate trading signals.

* Execute and manage trades automatically.

* Monitor performance, capital exposure and operational health.

### Core trading strategies

| Strategy              | Purpose                                 | Priority |
| --------------------- | --------------------------------------- | -------- |
| Early launch scanner  | Detect newly created tokens             | P0       |
| AI token scoring      | Evaluate potential opportunities        | P0       |
| Sniper engine         | Enter qualifying new launches           | P1       |
| Smart-wallet tracking | Identify potentially profitable traders | P1       |
| Copy trading          | Mirror selected wallet activity         | P1       |
| Automated exits       | Manage positions and profits            | P0       |
| Portfolio management  | Track exposure and performance          | P0       |

P0 means required for the first functional release. P1 means the next major release.

### Product operating modes

* Discovery: monitoring without trading.

* Paper: simulated orders and positions.

* Assisted: AI generates signals, user approves orders.

* Autonomous: AI executes within predefined risk limits.

* Emergency: cancel pending strategies and disable new entries.

Live trading must be explicitly enabled. Installing the app must never automatically authorize real-money trading.

### 2. Integration strategy and provider adapters

This is the most important engineering section because it determines what we can actually automate.

### 2.1 Provider capability matrix

Integration status is based on published documentation checked for this specification. Provider access and terms must be revalidated before production.

| Provider    | Adapter           | Integration method              | Status      |
| ----------- | ----------------- | ------------------------------- | ----------- |
| GMGN        | GmgnAdapter       | Approved API                    | Conditional |
| Trojan      | TrojanAdapter     | Official bot/deep links         | Limited     |
| Axiom       | AxiomAdapter      | External research links         | Limited     |
| Pump.fun    | PumpAdapter       | Official SDK/on-chain           | Supported   |
| PumpSwap    | PumpSwapAdapter   | Official SDK/on-chain           | Supported   |
| Solana RPC  | SolanaAdapter     | RPC/WebSocket                   | Supported   |
| Market data | MarketDataAdapter | Licensed data provider/on-chain | Supported   |

### GMGN adapter

GMGN publishes a cooperation API for professional trading integrations. Access requires approval and an API key. Its documented API has a rate limit of one request every five seconds per key. GMGN Tutorial

Responsibilities:

* Read supported token information.

* Obtain supported swap routes.

* Submit transactions only through approved workflows.

* Normalize external responses.

* Handle API errors and rate limits.

Never make GMGN a mandatory trading dependency.

### Trojan adapter

Trojan should initially be treated as an external trading integration, not as a programmable execution API.

Responsibilities:

* Open official Trojan trading interface.

* Link to relevant token information.

* Provide supported wallet or transaction references where available.

* Track independently verifiable on-chain transactions.

Do not automate Telegram through unofficial scraping or copy session credentials.

### Axiom adapter

Axiom is initially a research integration.

Responsibilities:

* Open token and wallet research pages.

* Link to independent token analytics.

* Allow the user to record research observations.

* Compare Axiom-observed activity with independently indexed blockchain activity.

I have not established a supported public Axiom developer API. An unofficial API or copied browser session is not an acceptable production integration.

### Native Pump.fun adapter

This is our primary execution integration.

The official Pump documentation and SDKs cover the bonding curve and PumpSwap. The current published SDK family includes:

* `@pump-fun/pump-sdk`

* `@pump-fun/pump-swap-sdk`

The application must support both pre-graduation bonding-curve trades and post-graduation PumpSwap trades.

Official references:

* [Pump public documentation](https://github.com/pump-fun/pump-public-docs?utm_source=chatgpt.com)

* [Pump SDK](https://www.npmjs.com/package/@pump-fun/pump-sdk?utm_source=chatgpt.com)

* [PumpSwap SDK](https://www.npmjs.com/package/@pump-fun/pump-swap-sdk?utm_source=chatgpt.com)

### Jupiter adapter

Jupiter can serve as an additional routing provider for supported swap pairs. It must not replace the native Pump adapter for launch-stage transactions.

Its Swap API provides transaction-building and execution workflows, but route availability depends on the supported liquidity sources.

### 2.2 Adapter interface

Every external integration should implement the same normalized interface.

```ts
export interface TradingProvider {
  readonly name: string;

  getCapabilities(): Promise<ProviderCapabilities>;

  getToken?(mint: string): Promise<TokenSnapshot>;

  getWalletActivity?(
    wallet: string,
    cursor?: string
  ): Promise<WalletActivityPage>;

  getQuote?(
    request: QuoteRequest
  ): Promise<QuoteResult>;

  buildTransaction?(
    request: SwapRequest
  ): Promise<UnsignedTransaction>;

  healthCheck(): Promise<ProviderHealth>;
}
```

Capabilities must be explicit:

```ts
interface ProviderCapabilities {
  tokenDiscovery: boolean;
  walletTracking: boolean;
  quote: boolean;
  transactionBuilding: boolean;
  transactionSubmission: boolean;
  copyTrading: boolean;
  autoSell: boolean;
}
```

This prevents PumpPilot from assuming a provider can perform an operation that it does not support.

### 2.3 Provider fallback policy

| Failure                      | Fallback                         |
| ---------------------------- | -------------------------------- |
| GMGN unavailable             | Native market-data sources       |
| Trojan unavailable           | Native execution engine          |
| Axiom unavailable            | Independent blockchain analytics |
| RPC unavailable              | Secondary RPC endpoint           |
| Data feed delayed            | Disable new entries              |
| Transaction submission fails | Reconcile signature before retry |

Never blindly retry a transaction after a timeout. First check whether the original signature landed.

### 3. System architecture

Use a modular monolith for the first release, with independently deployable background workers. This is easier to develop, debug and operate than starting with microservices.

### 3.1 Backend modules

| Module       | Responsibility                             |
| ------------ | ------------------------------------------ |
| Auth         | Users, sessions, authentication            |
| Wallet       | Wallet registration and signing policies   |
| Integrations | GMGN, Trojan, Axiom, RPC adapters          |
| Discovery    | New token detection                        |
| Intelligence | Token and wallet scoring                   |
| Strategy     | Trading rules and signals                  |
| Execution    | Quotes, transactions and order lifecycle   |
| Risk         | Exposure, limits and circuit breakers      |
| Portfolio    | Positions, balance and P&L                 |
| Notification | Push notifications and alerts              |
| Audit        | Immutable decision and transaction records |

### 3.2 Runtime topology

```text
PWA frontend
Cloud-hosted React application

Fastify API server
Authentication · REST · WebSocket

Trading worker
Strategy and execution

Data worker
Indexing and scoring

Risk worker
Pre-trade and ongoing checks

Notification worker
Alerts and reporting

Redis + PostgreSQL
Queues · Cache · Persistent data

Solana infrastructure
RPC · WebSockets · Pump programs · Transaction signing
```

### Cloud deployment

Recommended initial deployment:

* One API container.

* One market-data/indexer worker.

* One strategy and execution worker.

* One PostgreSQL database.

* One Redis instance.

* One managed secret/key-management service.

Use Docker containers, managed PostgreSQL and Redis, and a persistent worker runtime. Do not rely on serverless functions for continuous WebSocket monitoring.

### 4. AI intelligence and strategy engine

This is where PumpPilot differentiates itself from ordinary trading terminals.

### 4.1 Token intelligence pipeline

1. Discovery — Subscribe to new token creation events and relevant trading activity.
2. Data enrichment — Collect reserves, liquidity, market capitalization, transaction activity, holder distribution and creator history.
3. Risk screening — Identify suspicious ownership, concentrated holdings, unusual trading patterns and liquidity problems.
4. Wallet intelligence — Examine tracked wallets' historical realized performance, holding times and trading consistency.
5. Scoring — Calculate a normalized opportunity score and confidence level.
6. Execution decision — Pass qualifying signals through risk management before any transaction is built.

### 4.2 Token scoring model

Start with an explainable weighted scoring model.

| Factor                               | Weight |
| ------------------------------------ | ------ |
| Liquidity and market depth           | 20%    |
| Transaction activity                 | 15%    |
| Holder distribution                  | 15%    |
| Wallet quality                       | 15%    |
| Creator history                      | 15%    |
| Market momentum                      | 10%    |
| Token age and launch characteristics | 10%    |
| Total                                | 100%   |

Proposed initial thresholds:

* 80–100: High-priority research candidate.

* 65–79: Watchlist.

* 45–64: Weak opportunity.

* Below 45: Reject.

These are experimental research scores, not calibrated probabilities of profitability.

### Hard rejection rules

A token should be rejected independently of its score if:

* Its mint or freeze authorities violate configured policy.

* Liquidity is below the strategy's minimum.

* A simulated sale indicates unacceptable price impact.

* Holder concentration exceeds limits.

* Creator or linked-wallet activity triggers risk rules.

* Token metadata or trading data cannot be verified.

* Transaction simulation fails.

Token-2022 extensions must be explicitly inspected. Do not assume that every token follows ordinary SPL token behavior.

### 4.3 Smart-wallet intelligence

The wallet-scoring engine should examine:

* Realized profit and loss.

* Win rate.

* Number of completed trades.

* Average holding period.

* Maximum drawdown.

* Average profit relative to average loss.

* Performance by market condition.

* Entry timing.

* Token selection consistency.

* Suspicious wallet clustering.

Avoid ranking wallets using only unrealized profit or recent winning streaks.

A wallet needs a minimum history before it can qualify for automatic copying.

### 4.4 Copy-trading engine

Use proportional position sizing, subject to strict limits.

For example:

```ts
interface CopyTradingConfig {
  sourceWallet: string;
  enabled: boolean;

  sizingMode:
    | "fixed"
    | "proportional";

  fixedAmountSol?: number;
  proportionalRatio?: number;

  maxTradeSol: number;
  maxDailyExposureSol: number;

  copyBuys: boolean;
  copySells: boolean;

  minWalletScore: number;
}
```

Important: copy trading should not blindly reproduce the original wallet's transactions. If the source wallet enters a token with insufficient remaining liquidity, PumpPilot should reject or reduce the trade.

### 4.5 Autonomous trading engine

Use a state machine:

```text
DISCOVERED
    |
    v
ENRICHING
    |
    v
RISK_SCREENING
    |
    v
SCORED
    |
    v
SIGNAL_APPROVED
    |
    v
RISK_APPROVED
    |
    v
ORDER_PENDING
    |
    v
EXECUTING
    |
    v
POSITION_OPEN
    |
    v
EXIT_SIGNAL
    |
    v
CLOSING
    |
    v
CLOSED
```

Every transition should be persisted. A restarted worker must recover its state without duplicating trades.

### 5. Database architecture

Use PostgreSQL as the source of truth. Redis is for temporary data, locks, rate limits and queues—not authoritative wallet balances or trade history.

### 5.1 Entity relationship model

```mermaid
erDiagram
    USERS ||--o{ WALLETS : owns
    USERS ||--o{ STRATEGIES : configures
    USERS ||--o{ API_KEYS : manages
    STRATEGIES ||--o{ SIGNALS : generates
    TOKENS ||--o{ SIGNALS : receives
    TOKENS ||--o{ TRADES : traded
    WALLETS ||--o{ TRADES : executes
    STRATEGIES ||--o{ TRADES : controls
    TRADES ||--o{ TRANSACTIONS : contains
    WALLETS ||--o{ TRACKED_WALLETS : follows
    TOKENS ||--o{ TOKEN_METRICS : measured
    USERS ||--o{ AUDIT_LOGS : creates
    USERS ||--o{ RISK_CONFIGS : configures
```

### 5.2 PostgreSQL schema

The following is the baseline migration. Use UUID primary keys, timestamps in UTC, `NUMERIC` for monetary quantities and unique blockchain signatures.

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  public_key TEXT NOT NULL,
  custody_mode TEXT NOT NULL,
  signer_reference TEXT,
  encrypted_key_reference TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, public_key)
);

CREATE TABLE tokens (
  mint TEXT PRIMARY KEY,
  name TEXT,
  symbol TEXT,
  creator_wallet TEXT,
  program_type TEXT,
  launch_time TIMESTAMPTZ,
  graduated BOOLEAN DEFAULT FALSE,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE token_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mint TEXT NOT NULL REFERENCES tokens(mint),
  observed_at TIMESTAMPTZ NOT NULL,
  liquidity_sol NUMERIC(30,12),
  market_cap_sol NUMERIC(30,12),
  volume_5m_sol NUMERIC(30,12),
  buys_5m INTEGER,
  sells_5m INTEGER,
  holder_count INTEGER,
  concentration_score NUMERIC(8,4),
  risk_score NUMERIC(8,4),
  UNIQUE(mint, observed_at)
);

CREATE TABLE tracked_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  public_key TEXT NOT NULL,
  wallet_score NUMERIC(8,4),
  realized_pnl_sol NUMERIC(30,12),
  win_rate NUMERIC(8,4),
  enabled BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, public_key)
);

CREATE TABLE strategies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  strategy_type TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'paper',
  config JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'disabled',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id UUID REFERENCES strategies(id),
  mint TEXT NOT NULL REFERENCES tokens(mint),
  signal_type TEXT NOT NULL,
  score NUMERIC(8,4),
  confidence NUMERIC(8,4),
  reason JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  wallet_id UUID NOT NULL REFERENCES wallets(id),
  strategy_id UUID REFERENCES strategies(id),
  signal_id UUID REFERENCES signals(id),
  mint TEXT NOT NULL REFERENCES tokens(mint),
  side TEXT NOT NULL,
  mode TEXT NOT NULL,
  amount_sol NUMERIC(30,12),
  token_amount NUMERIC(40,0),
  average_price NUMERIC(30,15),
  realized_pnl_sol NUMERIC(30,12),
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id UUID NOT NULL REFERENCES trades(id),
  signature TEXT UNIQUE,
  status TEXT NOT NULL,
  slot BIGINT,
  fee_lamports NUMERIC(30,0),
  error JSONB,
  submitted_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ
);

CREATE TABLE risk_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  max_trade_sol NUMERIC(30,12) NOT NULL,
  max_daily_loss_sol NUMERIC(30,12) NOT NULL,
  max_open_positions INTEGER NOT NULL,
  max_exposure_sol NUMERIC(30,12) NOT NULL,
  max_slippage_bps INTEGER NOT NULL,
  enabled BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  details JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_signals_mint_created
  ON signals(mint, created_at DESC);

CREATE INDEX idx_trades_user_status
  ON trades(user_id, status);

CREATE INDEX idx_metrics_mint_time
  ON token_metrics(mint, observed_at DESC);

CREATE INDEX idx_transactions_trade
  ON transactions(trade_id);
```

### 5.3 Additional production tables

Add these before live trading:

| Table                | Purpose                                 |
| -------------------- | --------------------------------------- |
| positions            | Current token quantities and cost basis |
| position_lots        | Individual entry lots and partial exits |
| provider_connections | Provider configuration and health       |
| provider_events      | Normalized external data events         |
| orders               | Requested order and lifecycle           |
| risk_events          | Rejections, circuit breakers and alerts |
| strategy_versions    | Versioned strategy configurations       |
| wallet_balances      | Reconciled on-chain balance snapshots   |
| daily_performance    | Daily realized and unrealized P&L       |
| webhook_events       | Notification delivery and deduplication |

Use a ledger-style accounting model for position accounting. Never derive total profit solely from the latest token price.

### 6. Backend API contracts

Use REST for commands and queries, WebSockets for real-time updates.

Base URL:

```text
/api/v1
```

All authenticated endpoints require a valid user session or scoped access token.

### 6.1 API route specification

| Method | Endpoint                        | Purpose                   |
| ------ | ------------------------------- | ------------------------- |
| POST   | /auth/register                  | Register user             |
| POST   | /auth/login                     | Authenticate              |
| GET    | /dashboard                      | Dashboard summary         |
| GET    | /tokens                         | Search discovered tokens  |
| GET    | /tokens/:mint                   | Token details             |
| GET    | /tokens/:mint/score             | AI score and reasoning    |
| GET    | /wallets/tracked                | Tracked wallets           |
| POST   | /wallets/tracked                | Add wallet                |
| GET    | /strategies                     | List strategies           |
| POST   | /strategies                     | Create strategy           |
| PATCH  | /strategies/:id                 | Update strategy           |
| POST   | /strategies/:id/enable          | Enable strategy           |
| POST   | /strategies/:id/disable         | Disable strategy          |
| GET    | /positions                      | Open positions            |
| GET    | /trades                         | Trading history           |
| POST   | /orders/preview                 | Simulate order            |
| POST   | /orders                         | Request order             |
| POST   | /orders/:id/cancel              | Cancel eligible order     |
| GET    | /risk/config                    | Read risk configuration   |
| PATCH  | /risk/config                    | Update risk configuration |
| POST   | /system/emergency-stop          | Stop new entries          |
| GET    | /integrations                   | Provider status           |
| POST   | /integrations/:provider/connect | Connect provider          |
| GET    | /health                         | Service health            |

### 6.2 Order request

Example:

```json
{
  "mint": "TOKEN_MINT_ADDRESS",
  "side": "buy",
  "amountSol": "0.01",
  "mode": "paper",
  "strategyId": "STRATEGY_UUID",
  "maxSlippageBps": 100,
  "idempotencyKey": "unique-order-reference"
}
```

The server must independently validate:

* User ownership.

* Strategy permissions.

* Trading mode.

* Wallet authorization.

* Available SOL.

* Maximum trade size.

* Maximum exposure.

* Token risk status.

* Slippage and price impact.

* Duplicate order submissions.

Never accept a client-provided `approved: true` or client-calculated risk score as authorization.

### 6.3 Order response

```json
{
  "orderId": "ORDER_UUID",
  "status": "pending",
  "mode": "paper",
  "mint": "TOKEN_MINT_ADDRESS",
  "side": "buy",
  "requestedAmountSol": "0.01",
  "riskApproved": true,
  "execution": {
    "provider": "native-pump",
    "signature": null
  },
  "createdAt": "2026-12-05T20:00:00Z"
}
```

### 6.4 Real-time WebSocket events

Endpoint:

```text
/ws/v1
```

Event types:

```ts
type PumpPilotEvent =
  | { type: "token.discovered"; data: Token }
  | { type: "token.scored"; data: TokenScore }
  | { type: "signal.created"; data: Signal }
  | { type: "risk.rejected"; data: RiskEvent }
  | { type: "order.updated"; data: Order }
  | { type: "trade.confirmed"; data: Trade }
  | { type: "position.updated"; data: Position }
  | { type: "portfolio.updated"; data: Portfolio }
  | { type: "system.alert"; data: SystemAlert };
```

Use authenticated subscriptions, server-side authorization and event sequence numbers to handle reconnects.

### 7. Security architecture

This application controls financial assets. Security must be built into the architecture from the beginning.

### 7.1 Wallet custody

I recommend a dedicated wallet with a policy-controlled signer.

Preferred options:

* Managed MPC or policy-based signing infrastructure.

* Hardware-backed signing service.

* Dedicated encrypted signing service under strict isolation.

Avoid keeping a plaintext private key in:

* Browser local storage.

* PWA JavaScript.

* PostgreSQL.

* Redis.

* Ordinary application environment variables.

* Logs or crash reports.

A cloud KMS protects encryption keys, but it does not automatically provide Solana transaction signing. The signer must explicitly support the required transaction format and authorization policies.

### 7.2 Transaction signing pipeline

```text
Trading signal
    |
    v
Risk authorization
    |
    v
Transaction construction
    |
    v
Transaction simulation and inspection
    |
    v
Policy-controlled signer
Spending limits · Program allowlist · Session authorization
    |
    v
Solana transaction submission
    |
    v
Confirmation and reconciliation
```

### 7.3 Mandatory security controls

| Control                | Requirement                               |
| ---------------------- | ----------------------------------------- |
| Authentication         | Strong password and optional passkeys/MFA |
| Sessions               | Secure, HttpOnly cookies                  |
| API keys               | Encrypted, scoped and rotatable           |
| Wallet signing         | Restricted signing policies               |
| Transaction simulation | Required before signing                   |
| Program allowlist      | Approved programs only                    |
| Spending limit         | Per-trade and daily limits                |
| Idempotency            | Prevent duplicate trades                  |
| Audit trail            | Record every critical action              |
| Emergency stop         | Immediately prevent new entries           |
| Rate limiting          | Protect APIs and trading endpoints        |
| Backups                | Encrypted database backups                |

Additional requirements:

* Use CSRF protection on cookie-authenticated state-changing requests.

* Use strict CORS and Content Security Policy.

* Encrypt provider credentials using envelope encryption.

* Never store wallet seed phrases in the frontend.

* Require explicit authorization before changing from paper to live mode.

* Require a fresh user confirmation when enabling autonomous trading.

* Keep a separate operational wallet for fees if required.

* Monitor unexpected token transfers and unauthorized signer activity.

### 7.4 Emergency-stop behavior

Emergency stop must:

* Prevent new entry signals from reaching execution.

* Disable all autonomous strategies.

* Stop pending unsigned order creation.

* Cancel cancellable external orders.

* Preserve monitoring of open positions.

* Alert the owner.

* Record the shutdown event.

It must not automatically market-sell every position. In a liquidity crisis, an indiscriminate liquidation could make losses worse.

### 7.5 Risk engine

Recommended initial testing limits:

| Parameter                  | Initial value |
| -------------------------- | ------------- |
| Maximum trade              | 0.01 SOL      |
| Maximum open positions     | 2             |
| Maximum daily loss         | 0.05 SOL      |
| Maximum portfolio exposure | 0.1 SOL       |
| Maximum slippage           | 1%            |
| Maximum copy wallets       | 2             |
| Live mode                  | Disabled      |

These are configurable engineering defaults, not validated trading parameters.

The risk engine must use actual confirmed balances, not cached dashboard values. It must also reserve enough SOL for fees and failed transaction costs.

### 8. Frontend architecture

The PWA should be designed for Android first, but remain responsive on desktop.

### 8.1 Navigation

PumpPilot AI navigation:

* Dashboard

* Scanner

* Wallets

* Strategies

* Portfolio

* Settings

### Dashboard components

* Total wallet balance.

* Realized and unrealized P&L.

* Daily loss limit indicator.

* Bot operating status.

* Active strategies.

* Open positions.

* Recent signals.

* Latest execution events.

* Emergency-stop control.

### Design direction

* Dark premium trading interface.

* Graphite/near-black background.

* Arctic cyan and lime accents.

* Glass-effect panels used selectively.

* Compact numerical typography.

* Clear green/red profit and loss indicators.

* Mobile bottom navigation.

* Desktop sidebar.

### 8.2 Recommended frontend packages

| Package            | Role                    |
| ------------------ | ----------------------- |
| React              | UI                      |
| Vite               | Build system            |
| TypeScript         | Type safety             |
| Tailwind CSS       | Styling                 |
| shadcn/ui          | UI components           |
| TanStack Query     | Server state            |
| Zustand            | Local application state |
| React Router       | Navigation              |
| Recharts           | Analytics               |
| Lightweight Charts | Trading charts          |
| Zod                | Runtime validation      |
| React Hook Form    | Forms                   |
| Lucide React       | Icons                   |
| vite-plugin-pwa    | PWA installation        |

The PWA must never sign trades or store private keys itself. All sensitive operations remain in the backend.

### 9. Project repository structure

Use a monorepo so the frontend, backend, trading engine and provider adapters can evolve together.

```text
pumppilot-ai/
│
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   ├── components/
│   │   │   ├── pages/
│   │   │   ├── features/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── scanner/
│   │   │   │   ├── wallets/
│   │   │   │   ├── strategies/
│   │   │   │   └── portfolio/
│   │   │   ├── hooks/
│   │   │   ├── services/
│   │   │   └── stores/
│   │   └── public/
│   │
│   └── api/
│       └── src/
│           ├── modules/
│           │   ├── auth/
│           │   ├── wallets/
│           │   ├── tokens/
│           │   ├── strategies/
│           │   ├── signals/
│           │   ├── orders/
│           │   ├── portfolio/
│           │   └── integrations/
│           ├── routes/
│           ├── middleware/
│           └── server.ts
│
├── workers/
│   ├── discovery/
│   ├── market-data/
│   ├── intelligence/
│   ├── strategy/
│   ├── execution/
│   ├── risk/
│   └── notifications/
│
├── packages/
│   ├── database/
│   ├── shared-types/
│   ├── validation/
│   ├── provider-adapters/
│   │   ├── gmgn/
│   │   ├── trojan/
│   │   ├── axiom/
│   │   ├── pump/
│   │   ├── pumpswap/
│   │   ├── solana/
│   │   └── jupiter/
│   ├── trading-engine/
│   ├── risk-engine/
│   └── accounting/
│
├── infrastructure/
│   ├── docker/
│   ├── database/
│   ├── monitoring/
│   └── deployment/
│
├── docs/
│   ├── architecture.md
│   ├── api-contracts.md
│   ├── security.md
│   ├── trading-strategies.md
│   └── deployment.md
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── simulation/
│   ├── security/
│   └── e2e/
│
├── docker-compose.yml
├── pnpm-workspace.yaml
├── turbo.json
├── package.json
├── .env.example
└── README.md
```

### 9.1 Development dependencies

Recommended baseline:

| Area       | Packages                                      |
| ---------- | --------------------------------------------- |
| Monorepo   | pnpm, turbo                                   |
| Backend    | fastify, @fastify/cookie, @fastify/websocket  |
| Validation | zod                                           |
| Database   | drizzle-orm, postgres                         |
| Queue      | bullmq, ioredis                               |
| Solana     | @solana/web3.js, @solana/kit where compatible |
| Pump       | @pump-fun/pump-sdk, @pump-fun/pump-swap-sdk   |
| Frontend   | react, vite, tailwindcss                      |
| Charts     | lightweight-charts, recharts                  |
| Logging    | pino                                          |
| Monitoring | prom-client, OpenTelemetry                    |
| Testing    | vitest, playwright, fast-check                |
| Security   | argon2, helmet or Fastify security plugins    |

Do not install every package immediately. The Pump SDK's dependency compatibility must be checked against the chosen Solana transaction libraries. Use one canonical transaction representation inside the execution engine.

### 9.2 Environment configuration

Example `.env.example`:

```env
NODE_ENV=development
PORT=3000

DATABASE_URL=
REDIS_URL=

SOLANA_RPC_URL=
SOLANA_WS_URL=
SOLANA_BACKUP_RPC_URL=

GMGN_API_KEY=

SIGNER_SERVICE_URL=
SIGNER_SERVICE_TOKEN=

SESSION_SECRET=
ENCRYPTION_KEY_REFERENCE=

PUSH_PUBLIC_KEY=
PUSH_PRIVATE_KEY=

LOG_LEVEL=info
```

Use deployment secrets for actual credentials. The example file should contain no real secrets.

### 10. Trading execution design

### 10.1 Native execution

Implement two separate venue handlers:

```ts
interface VenueExecutor {
  quote(input: QuoteRequest): Promise<QuoteResult>;

  build(input: SwapRequest): Promise<UnsignedTransaction>;

  simulate(
    transaction: UnsignedTransaction
  ): Promise<SimulationResult>;

  submit(
    transaction: SignedTransaction
  ): Promise<SubmissionResult>;

  reconcile(
    signature: string
  ): Promise<TransactionStatus>;
}
```

Implementations:

* `PumpBondingCurveExecutor`

* `PumpSwapExecutor`

* `JupiterExecutor` for supported external routes

The router must identify whether a token is still on its bonding curve or has graduated. It must never send a pre-graduation transaction to the wrong venue.

### 10.2 Transaction lifecycle

1. Receive approved order.
2. Acquire an order-level execution lock.
3. Verify risk approval is still valid.
4. Fetch current token and venue state.
5. Calculate expected output and price impact.
6. Build the transaction.
7. Simulate the transaction.
8. Inspect program IDs, accounts and token transfers.
9. Request policy-controlled signing.
10. Submit transaction.
11. Confirm using the transaction signature.
12. Reconcile wallet balances and token quantities.
13. Update positions and accounting.
14. Release execution lock.

Use a durable queue and a transactional outbox pattern to prevent database and worker state from becoming inconsistent.

### 10.3 Position accounting

A position should contain:

* Token mint.

* Total acquired quantity.

* Remaining quantity.

* Total SOL spent.

* Entry fees.

* Exit proceeds.

* Realized P&L.

* Unrealized P&L.

* Average cost basis.

* Last verified on-chain balance.

For partial exits, account for individual entry lots. Calculate fees, slippage and priority costs in realized P&L.

### 11. Testing and reliability

Automated trading needs more than ordinary frontend tests.

| Test                   | What it proves                            |
| ---------------------- | ----------------------------------------- |
| Unit tests             | Scoring and risk calculations             |
| Adapter tests          | Provider responses are normalized         |
| Integration tests      | Database and queue consistency            |
| Transaction simulation | Correct instructions and account handling |
| Idempotency tests      | No duplicate execution                    |
| Reconciliation tests   | Correct balances and P&L                  |
| Failure injection      | Recovery from RPC/provider outages        |
| Security tests         | Unauthorized trades are rejected          |
| Load tests             | Discovery streams don't overwhelm workers |
| End-to-end tests       | Complete user workflows                   |

### Critical test scenarios

* Pump.fun token graduates during a pending order.

* Token is sold by its creator while an order is being prepared.

* RPC provider becomes unavailable.

* Transaction is submitted but confirmation times out.

* Duplicate signal arrives.

* User activates emergency stop during execution.

* Worker restarts while an order is pending.

* Token has unsupported transfer restrictions.

* A copied wallet sells before our buy confirms.

* The actual output is below the minimum acceptable amount.

Production rule: no live trade should be considered successful merely because the API returned a transaction signature. Confirm the actual on-chain result.

### 12. Development milestones

I'd build this in eight controlled phases.

#### Phase 1 — Foundation and PWA (3–4 days)

* Monorepo setup.

* Authentication.

* Responsive PWA.

* Database and migrations.

* Dashboard shell.

**Deliverable:** Installable working application.

#### Phase 2 — Solana and Pump data (4–6 days)

* RPC and WebSocket connections.

* New-token discovery.

* Pump and PumpSwap indexing.

* Token and wallet records.

* Market-data normalization.

**Deliverable:** Live token scanner.

#### Phase 3 — Intelligence (4–6 days)

* Token scoring.

* Risk screening.

* Wallet analytics.

* GMGN integration feasibility.

* Axiom and Trojan research links.

**Deliverable:** Intelligence dashboard.

#### Phase 4 — Strategy engine (4–5 days)

* Strategy configuration.

* Sniper signal generation.

* Copy trading rules.

* Automated exit conditions.

* Persistent state machine.

**Deliverable:** Working strategy engine.

#### Phase 5 — Native execution (5–7 days)

* Pump bonding-curve executor.

* PumpSwap executor.

* Signing integration.

* Simulation and transaction confirmation.

* Position accounting.

**Deliverable:** Paper execution and testnet-compatible infrastructure where available.

#### Phase 6 — Risk and simulation (4–5 days)

* Risk engine.

* Portfolio limits.

* Paper trading.

* Historical replay.

* Emergency shutdown.

**Deliverable:** Fully testable paper-trading bot.

#### Phase 7 — Security and deployment (4–6 days)

* Production signer.

* Cloud deployment.

* Database backup.

* Monitoring and alerts.

* Security testing.

**Deliverable:** Production-ready infrastructure.

#### Phase 8 — Controlled live release (3–5 days, plus observation time)

* Small-wallet deployment.

* Strict trading limits.

* Execution verification.

* Performance evaluation.

* Gradual feature activation.

**Deliverable:** Live PumpPilot AI release.

Indicative engineering estimates, not guaranteed delivery dates. Provider approval, infrastructure access, security review and live-market testing may extend the schedule.

### 13. Deployment and operating costs

We should keep infrastructure affordable until the trading system proves reliable.

| Resource         | Initial recommendation                     |
| ---------------- | ------------------------------------------ |
| Frontend hosting | Static PWA hosting                         |
| API hosting      | Small persistent cloud instance            |
| Worker hosting   | Persistent worker process                  |
| Database         | Managed PostgreSQL                         |
| Queue/cache      | Managed Redis                              |
| RPC              | Solana RPC provider with WebSocket support |
| Data indexing    | RPC initially; dedicated indexer as needed |
| Signing          | Managed policy-based signing               |
| Monitoring       | Logs, metrics and error alerts             |

Potential infrastructure providers to evaluate:

* [Render](https://render.com/?utm_source=chatgpt.com)

* [Railway](https://railway.com/?utm_source=chatgpt.com)

* [Supabase](https://supabase.com/?utm_source=chatgpt.com)

* [Helius](https://www.helius.dev/?utm_source=chatgpt.com)

* [QuickNode](https://www.quicknode.com/?utm_source=chatgpt.com)

Do not assume free tiers support continuous WebSockets, production trading workloads or adequate uptime. Actual costs depend on RPC volume, indexing requirements, database usage and signer pricing.

### 13.1 Release acceptance criteria

PumpPilot AI is ready for its first controlled live release only when:

* PWA installs and works on Android.

* Authentication and session security pass testing.

* Token discovery works reliably.

* Pump.fun and PumpSwap venue detection works.

* Token scoring produces explainable results.

* Wallet analytics reconcile with on-chain history.

* Paper trades execute without duplicate orders.

* Position accounting includes fees and partial exits.

* Risk limits are enforced server-side.

* Emergency stop blocks new entries.

* Transaction simulation and signing policies are tested.

* RPC failover and worker recovery work.

* Database backups and monitoring are operational.

* Live mode requires explicit authorization.

* Security review has no unresolved critical findings.

### 14. Implementation order — what we build first

I recommend avoiding the temptation to implement all integrations simultaneously.

Our first working version should contain:

**PumpPilot AI — MVP, first target**

P0 — six essential components:

* Android-installable dashboard.

* Solana wallet connection and secure wallet registration.

* Pump.fun new-token scanner.

* Explainable AI token scoring.

* Paper trading and portfolio accounting.

* Risk-management and emergency-stop engine.

Then expand:

* GMGN approved integration.

* Smart-wallet tracking.

* Automated copy trading.

* Native Pump.fun sniping.

* PumpSwap execution.

* Autonomous position management.

### 15. Official technical references

These should be the primary sources used during implementation, rather than random third-party trading SDKs.

| Technology    | Documentation          |
| ------------- | ---------------------- |
| Pump programs | Pump public docs       |
| Pump SDK      | Pump SDK               |
| PumpSwap SDK  | PumpSwap SDK           |
| GMGN API      | GMGN developer docs    |
| Solana        | Solana developers      |
| Jupiter       | Jupiter developer docs |
| PostgreSQL    | PostgreSQL docs        |
| Fastify       | Fastify docs           |

Pump.fun's bonding curve and PumpSwap are separate trading environments. Their current program instructions and SDK versions must be checked during each integration release.

### 16. Project implementation checklist

This is the execution sequence I would use to keep development organized.

PumpPilot development tracker — 0/23 completed:

- [ ] Create GitHub repository pumppilot-ai
- [ ] Initialize pnpm + Turborepo monorepo
- [ ] Create React + Vite PWA
- [ ] Set up Fastify backend
- [ ] Set up PostgreSQL and Drizzle migrations
- [ ] Configure Redis and BullMQ
- [ ] Implement authentication and authorization
- [ ] Implement Solana RPC adapter
- [ ] Implement Pump.fun discovery worker
- [ ] Implement PumpSwap discovery
- [ ] Build token scoring engine
- [ ] Build wallet intelligence engine
- [ ] Build paper-trading executor
- [ ] Build position accounting
- [ ] Build server-side risk engine
- [ ] Build Android dashboard
- [ ] Implement GMGN adapter after API approval
- [ ] Implement Trojan and Axiom external adapters
- [ ] Implement native transaction builders
- [ ] Integrate secure transaction signer
- [ ] Complete security and failure testing
- [ ] Deploy cloud services
- [ ] Enable controlled live trading

This checklist is an in-conversation tracker, not yet a persistent project-management integration.

### My final engineering recommendation

Build PumpPilot as an independent trading platform with three optional external intelligence integrations.

Do not make the app a wrapper around three other bots. Own the scanner, risk engine, transaction execution, accounting and strategy logic.

That gives us something much more valuable: an extensible trading platform where external providers can be replaced without rebuilding the core.

The immediate next development task should be Phase 1: create the actual GitHub monorepo, install the dependencies, establish the database and build the first Android dashboard.

I would keep live trading disabled throughout this first phase. I'm not a financial advisor, and we should validate the system's execution and risk controls before exposing any capital.
