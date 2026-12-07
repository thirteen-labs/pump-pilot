# PumpPilot AI — Expo implementation plan

> Derived from [`rough-work.md`](./rough-work.md) on 2026-12-06.
> Backend, database, execution and risk sections carry over. The client, repository, delivery and testing sections are rewritten for an Expo / React Native Android app instead of a Vite PWA.

**Architecture finalized** · Android-first · Cloud execution

Project: PumpPilot AI
Category: Autonomous Solana trading and intelligence platform
Primary market: Pump.fun and PumpSwap
Interface: Installable Android app built with Expo (SDK 58) and React Native
Execution: Native Solana transaction engine running in the cloud
Hosting: Cloud, continuously running
Control device: Android phone
Trading mode: Hybrid AI — token discovery, wallet intelligence, launch sniping, copy trading and automated position management.

The central architectural decision is that PumpPilot AI owns its trading logic and paper trading engine. Pump.fun and PumpSwap are the initial market focus, with on chain data as the baseline. GMGN may provide supplementary research data if its access is confirmed to be free and permitted. Axiom and Trojan are manual research references, not planned integrations.

The project has a zero cost constraint. No provider becomes a runtime dependency until its cost and access terms are confirmed. If an optional provider changes access or goes offline, paper trading remains available using the baseline data path.

### Provider roles and constraints

| Provider | PumpPilot purpose | Current decision |
| --- | --- | --- |
| Pump.fun and PumpSwap | Token discovery and market data for the product's initial venues. | Use on chain data as the baseline. A supported public market data API and its terms are not verified yet. |
| GMGN | Supplementary market quotes, token research metrics, trending tokens, and candlestick data. | Its official Agent API describes read capabilities and requires an API key. Verify zero cost access, approval, rate limits, and data reuse terms before considering a read only adapter. Exclude its trading capabilities and signing keys. |
| Axiom | Manual research and comparison for token discovery, wallet tracking, and trading workflow. | No official developer data API was found in the documentation reviewed. Do not build an integration on undocumented access. |
| Trojan | Manual comparison for trading workflow and token research. | Official documentation describes its Telegram bot and terminal, not a developer data API. Do not build an integration unless supported API documentation is found. |
| Jupiter | Optional routing support for a later phase. | Not needed for discovery or paper trading. |

Any later provider integration must be optional, use a documented and permitted interface, and keep the app usable without it.

## 0. What changed from the original spec

| Area | Original (rough-work.md) | Expo plan |
| --- | --- | --- |
| Client | React + Vite PWA | Expo SDK 58, React Native 0.88, React 19 |
| Routing | React Router | Expo Router (file-based, typed routes) |
| Styling | Tailwind + shadcn/ui | React Native `StyleSheet` + existing theme tokens |
| Delivery | Static PWA hosting + `vite-plugin-pwa` | Expo Build (EAS) dev/preview/production builds |
| Updates | Service worker | Expo Update (OTA) with runtime versions |
| Push | Web push | `expo-notifications` + Expo Push Service |
| Device storage | localStorage / cookies | `expo-secure-store` (Android Keystore) |
| Database | Managed PostgreSQL | Neon Postgres (branching, pooled + direct connections) |
| Charts | Recharts / Lightweight Charts | Skia-based native charts (`victory-native`) |
| E2E tests | Playwright | Maestro on Android emulator/device |
| Env vars | `VITE_*` | `EXPO_PUBLIC_*` (public) + EAS env vars |
| App folder | `apps/web` | Repository root (`src/`) |
| Auth transport | HttpOnly cookies + CSRF | Bearer access/refresh tokens in SecureStore |
| Repo | pnpm + Turborepo | pnpm + Turborepo (unchanged) |

### 0.1 Expo-specific constraints to design around

* The phone is a **control surface**, never the execution engine. Killing the app must not stop trading or risk management.
* **Expo Go is not sufficient.** Push notifications, OTA updates, secure-store biometrics and custom native config need a development build (`expo-dev-client`). Plan for dev builds from day one.
* **`EXPO_PUBLIC_*` values are embedded in the JS bundle.** Never put a secret, provider key, signer credential or RPC admin key there.
* **Android background sockets die.** A live WebSocket is not a monitoring guarantee. Critical events (fills, stops, risk breaches) must arrive by push; the socket is for foreground freshness.
* **Money is not a JS `number`.** Keep amounts as decimal strings from the API and as lamports/`BigInt` internally. Never do float math on balances or P&L.
* **OTA updates cannot change native code.** A new native module or permission requires a new binary build, not an update.
* **No private keys on the device.** Not in SecureStore, not in JS, not in logs.
* **The app never connects to Postgres.** Neon is backend-only; the Expo client talks to the Fastify API, never to a database or a Neon Data API.
* **Neon has two connection modes.** Use the pooled (`-pooler`) URL for the API and workers, and the direct URL for migrations, restores and session-level work.
* **The pooler runs PgBouncer in transaction mode.** No `SET`/`RESET`, `LISTEN`/`NOTIFY`, session advisory locks or persistent temp tables on pooled connections. Use short transactions and row locks.
* **Neon can scale to zero.** An always-on trading system should keep the production branch warm with a minimum compute size and verified pool reconnection.

### 1. Product definition

PumpPilot AI will have five major responsibilities:

* Discover promising new Solana tokens.
* Evaluate token safety, market activity and wallet intelligence.
* Generate and validate trading signals.
* Execute and manage trades automatically.
* Monitor performance, capital exposure and operational health.

#### Core trading strategies

| Strategy | Purpose | Priority |
| --- | --- | --- |
| Early launch scanner | Detect newly created tokens | P0 |
| AI token scoring | Evaluate potential opportunities | P0 |
| Sniper engine | Enter qualifying new launches | P1 |
| Smart-wallet tracking | Identify potentially profitable traders | P1 |
| Copy trading | Mirror selected wallet activity | P1 |
| Automated exits | Manage positions and profits | P0 |
| Portfolio management | Track exposure and performance | P0 |

P0 means required for the first functional release. P1 means the next major release.

#### Product operating modes

* Discovery: monitoring without trading.
* Paper: simulated orders and positions.
* Assisted: AI generates signals, user approves orders.
* Autonomous: AI executes within predefined risk limits.
* Emergency: cancel pending strategies and disable new entries.

Live trading must be explicitly enabled. Installing the app must never automatically authorize real-money trading.

### 2. Integration strategy and provider adapters

This determines what can actually be automated.

#### 2.1 Provider capability matrix

Integration status is based on published documentation. Provider access and terms must be revalidated before production.

| Provider | Adapter | Integration method | Status |
| --- | --- | --- | --- |
| GMGN | Optional read only data adapter | Official Agent API, if access and terms meet the zero cost requirement | Not approved |
| Trojan | No adapter planned | Manual product research only | No documented developer data API found |
| Axiom | No adapter planned | Manual product research only | No documented developer data API found |
| Pump.fun | On chain data source | Solana RPC and protocol documentation | Baseline; supported market data API not verified |
| PumpSwap | On chain data source | Solana RPC and protocol documentation | Baseline; supported market data API not verified |
| Solana RPC | SolanaAdapter | RPC/WebSocket | Supported |
| Market data | MarketDataAdapter | Validated on chain data and approved optional sources | Supported |

#### GMGN research data

GMGN's official Agent API describes market quotes, token research metrics, trending tokens, and candlestick data. It requires an API key. Public documentation reviewed does not confirm whether use is free, the access approval process, or the terms for reusing its data. Resolve those questions before considering an adapter.

Responsibilities:

* Use only for supplementary research data if access is confirmed to be permitted and free.
* Normalize and validate external responses.
* Track the source and update time for displayed values.
* Keep the data optional so the app still works without GMGN.

Do not use GMGN trading endpoints or request signing keys. Never make GMGN a mandatory dependency.

#### Trojan research reference

Trojan is a manual product reference for trading workflow and token research. Its reviewed official documentation describes its Telegram bot and terminal, not a developer data API.

Do not automate its Telegram bot, scrape its interface, or copy session credentials. Reconsider an integration only if Trojan publishes a supported API and its terms meet the zero cost requirement.

#### Axiom research reference

Axiom is a manual product reference for token discovery, wallet tracking, and trading workflow. No official developer data API was found in the documentation reviewed.

Do not build an adapter using undocumented endpoints or copied browser sessions. A later app link or research note should not imply that Axiom data is integrated.

#### Pump.fun and PumpSwap data

Pump.fun and PumpSwap define the initial market focus. Use Solana RPC and documented on chain programs as the baseline for discovery and market activity.

The official Pump documentation and SDKs cover the bonding curve and PumpSwap. The current published SDK family includes:

* `@pump-fun/pump-sdk`
* `@pump-fun/pump-swap-sdk`

These sources do not by themselves establish a supported public market data API. Do not assume one exists. Live transaction execution is outside the current paper trading phase.

Official references:

* [Pump public documentation](https://github.com/pump-fun/pump-public-docs)

* [Pump SDK](https://www.npmjs.com/package/@pump-fun/pump-sdk)

* [PumpSwap SDK](https://www.npmjs.com/package/@pump-fun/pump-swap-sdk)

#### Jupiter

Jupiter may be considered later for routing, but it is not needed for discovery or paper trading and is not a current dependency.

Route availability depends on supported liquidity sources.

#### 2.2 Adapter interface

Every external integration implements the same normalized interface.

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

This prevents PumpPilot from assuming a provider can perform an operation it does not support.

#### 2.3 Provider fallback policy

| Failure | Fallback |
| --- | --- |
| GMGN unavailable | Native market-data sources |
| Trojan unavailable | Native execution engine |
| Axiom unavailable | Independent blockchain analytics |
| RPC unavailable | Secondary RPC endpoint |
| Data feed delayed | Disable new entries |
| Transaction submission fails | Reconcile signature before retry |

Never blindly retry a transaction after a timeout. First check whether the original signature landed.

### 3. System architecture

Use a modular monolith for the first release, with independently deployable background workers.

#### 3.1 Backend modules

| Module | Responsibility |
| --- | --- |
| Auth | Users, sessions, device registration |
| Wallet | Wallet registration and signing policies |
| Integrations | GMGN, Trojan, Axiom, RPC adapters |
| Discovery | New token detection |
| Intelligence | Token and wallet scoring |
| Strategy | Trading rules and signals |
| Execution | Quotes, transactions and order lifecycle |
| Risk | Exposure, limits and circuit breakers |
| Portfolio | Positions, balance and P&L |
| Notification | Expo push delivery and alerts |
| Audit | Immutable decision and transaction records |

#### 3.2 Runtime topology

```text
Expo Android app (control surface)
Expo Router · TanStack Query · SecureStore · Expo Notifications

        │ HTTPS / WSS / Expo Push
        ▼

Fastify API server
Auth · REST · WebSocket tickets · Push registration

Trading worker
Strategy and execution

Data worker
Indexing and scoring

Risk worker
Pre-trade and ongoing checks

Notification worker
Expo Push Service delivery

Redis + Neon Postgres
Queues · Cache · Persistent data

Solana infrastructure
RPC · WebSockets · Pump programs · Transaction signing
```

#### Cloud deployment

Recommended initial deployment:

* One API container.
* One market-data/indexer worker.
* One strategy and execution worker.
* One Neon Postgres project with a production branch (and a staging branch).
* One Redis instance.
* One managed secret/key-management service.

Use Docker containers, Neon Postgres, managed Redis, and a persistent worker runtime. Do not rely on serverless functions for continuous WebSocket monitoring. The database lives outside the container runtime and is reached through Neon's pooler.

The mobile app is distributed separately through Expo Build and Expo Update.

### 4. AI intelligence and strategy engine

#### 4.1 Token intelligence pipeline

1. Discovery — subscribe to new token creation events and relevant trading activity.
2. Data enrichment — reserves, liquidity, market capitalization, transaction activity, holder distribution and creator history.
3. Risk screening — suspicious ownership, concentrated holdings, unusual trading patterns and liquidity problems.
4. Wallet intelligence — tracked wallets' historical realized performance, holding times and trading consistency.
5. Scoring — normalized opportunity score and confidence level.
6. Execution decision — pass qualifying signals through risk management before any transaction is built.

#### 4.2 Token scoring model

Start with an explainable weighted scoring model.

| Factor | Weight |
| --- | --- |
| Liquidity and market depth | 20% |
| Transaction activity | 15% |
| Holder distribution | 15% |
| Wallet quality | 15% |
| Creator history | 15% |
| Market momentum | 10% |
| Token age and launch characteristics | 10% |
| Total | 100% |

Proposed initial thresholds:

* 80–100: high-priority research candidate.
* 65–79: watchlist.
* 45–64: weak opportunity.
* Below 45: reject.

These are experimental research scores, not calibrated probabilities of profitability.

#### Hard rejection rules

A token is rejected independently of its score if:

* Mint or freeze authorities violate configured policy.
* Liquidity is below the strategy's minimum.
* A simulated sale indicates unacceptable price impact.
* Holder concentration exceeds limits.
* Creator or linked-wallet activity triggers risk rules.
* Token metadata or trading data cannot be verified.
* Transaction simulation fails.

Token-2022 extensions must be explicitly inspected. Do not assume every token follows ordinary SPL token behavior.

#### 4.3 Smart-wallet intelligence

The wallet-scoring engine examines:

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

Avoid ranking wallets using only unrealized profit or recent winning streaks. A wallet needs a minimum history before it can qualify for automatic copying.

#### 4.4 Copy-trading engine

Use proportional position sizing, subject to strict limits.

```ts
interface CopyTradingConfig {
  sourceWallet: string;
  enabled: boolean;

  sizingMode: "fixed" | "proportional";

  fixedAmountSol?: number;
  proportionalRatio?: number;

  maxTradeSol: number;
  maxDailyExposureSol: number;

  copyBuys: boolean;
  copySells: boolean;

  minWalletScore: number;
}
```

Copy trading should not blindly reproduce the original wallet's transactions. If the source wallet enters a token with insufficient remaining liquidity, PumpPilot should reject or reduce the trade.

#### 4.5 Autonomous trading engine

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

Every transition is persisted. A restarted worker must recover its state without duplicating trades.

### 5. Database architecture

PostgreSQL is the source of truth. Redis is for temporary data, locks, rate limits and queues — not authoritative wallet balances or trade history.

#### 5.1 Entity relationship model

```mermaid
erDiagram
    USERS ||--o{ WALLETS : owns
    USERS ||--o{ STRATEGIES : configures
    USERS ||--o{ API_KEYS : manages
    USERS ||--o{ DEVICES : registers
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

#### 5.2 PostgreSQL schema

Baseline migration. UUID primary keys, UTC timestamps, `NUMERIC` for monetary quantities, unique blockchain signatures.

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

#### 5.3 Additional production tables

Add these before live trading:

| Table | Purpose |
| --- | --- |
| positions | Current token quantities and cost basis |
| position_lots | Individual entry lots and partial exits |
| provider_connections | Provider configuration and health |
| provider_events | Normalized external data events |
| orders | Requested order and lifecycle |
| risk_events | Rejections, circuit breakers and alerts |
| strategy_versions | Versioned strategy configurations |
| wallet_balances | Reconciled on-chain balance snapshots |
| daily_performance | Daily realized and unrealized P&L |
| webhook_events | Notification delivery and deduplication |
| devices | Expo push tokens, platform, last seen |
| auth_sessions | Refresh-token families and revocation |

Use a ledger-style accounting model. Never derive total profit solely from the latest token price.

### 6. Backend API contracts

REST for commands and queries, WebSocket for real-time updates. Base URL: `/api/v1`.

The native client authenticates with bearer tokens. A future web admin console can add HttpOnly cookies plus CSRF.

#### 6.1 API route specification

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | /auth/register | Register user |
| POST | /auth/login | Authenticate |
| POST | /auth/refresh | Rotate access/refresh tokens |
| POST | /auth/logout | Revoke session |
| GET | /dashboard | Dashboard summary |
| GET | /tokens | Search discovered tokens |
| GET | /tokens/:mint | Token details |
| GET | /tokens/:mint/score | AI score and reasoning |
| GET | /wallets/tracked | Tracked wallets |
| POST | /wallets/tracked | Add wallet |
| DELETE | /wallets/tracked/:id | Remove wallet |
| GET | /strategies | List strategies |
| POST | /strategies | Create strategy |
| PATCH | /strategies/:id | Update strategy |
| POST | /strategies/:id/enable | Enable strategy |
| POST | /strategies/:id/disable | Disable strategy |
| GET | /positions | Open positions |
| GET | /trades | Trading history |
| POST | /orders/preview | Simulate order |
| POST | /orders | Request order |
| POST | /orders/:id/cancel | Cancel eligible order |
| GET | /risk/config | Read risk configuration |
| PATCH | /risk/config | Update risk configuration |
| POST | /system/emergency-stop | Stop new entries |
| GET | /integrations | Provider status |
| POST | /integrations/:provider/connect | Connect provider |
| POST | /devices | Register Expo push token |
| DELETE | /devices/:id | Unregister device |
| POST | /realtime/ticket | Short-lived WebSocket ticket |
| GET | /health | Service health |

#### 6.2 Order request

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

#### 6.3 Order response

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

#### 6.4 Real-time WebSocket events

Endpoint patterns:

```text
POST /api/v1/realtime/ticket   ->  { "ticket": "...", "expiresAt": "..." }
WSS  /ws/v1?ticket=...
```

A short-lived ticket is used because React Native's `WebSocket` does not reliably support custom auth headers.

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

This application controls financial assets. Security is architectural, not a feature.

#### 7.1 Wallet custody

Use a dedicated wallet with a policy-controlled signer.

Preferred options:

* Managed MPC or policy-based signing infrastructure.
* Hardware-backed signing service.
* Dedicated encrypted signing service under strict isolation.

Never keep a plaintext private key in:

* The Expo app, its bundle, SecureStore or AsyncStorage.
* Browser local storage.
* PostgreSQL.
* Redis.
* Ordinary application environment variables.
* Logs, crash reports or analytics.

A cloud KMS protects encryption keys but does not automatically provide Solana transaction signing. The signer must explicitly support the required transaction format and authorization policies.

#### 7.2 Transaction signing pipeline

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

#### 7.3 Mandatory security controls

| Control | Requirement |
| --- | --- |
| Authentication | Strong password, optional passkeys/MFA |
| Mobile sessions | Short-lived bearer access token + rotating refresh token in SecureStore |
| Session revocation | Per-device sessions, remote logout |
| API keys | Encrypted, scoped and rotatable |
| Wallet signing | Restricted signing policies |
| Transaction simulation | Required before signing |
| Program allowlist | Approved programs only |
| Spending limit | Per-trade and daily limits |
| Idempotency | Prevent duplicate trades |
| Audit trail | Record every critical action |
| Emergency stop | Immediately prevent new entries |
| Rate limiting | Protect APIs and trading endpoints |
| Backups | Encrypted database backups |
| Device hardening | SecureStore, biometric gate, screen-capture protection |
| App integrity | OTA code signing, no secrets in bundle |

Additional requirements:

* Encrypt provider credentials with envelope encryption.
* Require explicit reauthorization when switching paper → live.
* Require a fresh user confirmation when enabling autonomous trading.
* Keep a separate operational wallet for fees if required.
* Monitor unexpected token transfers and unauthorized signer activity.
* Do not log access or refresh tokens; redact `Authorization` headers.
* Treat push payloads as not secret — send a reference, fetch details over HTTPS.

#### 7.4 Emergency-stop behavior

Emergency stop must:

* Prevent new entry signals from reaching execution.
* Disable all autonomous strategies.
* Stop pending unsigned order creation.
* Cancel cancellable external orders.
* Preserve monitoring of open positions.
* Alert the owner via push.
* Record the shutdown event.

It must not automatically market-sell every position. In a liquidity crisis, indiscriminate liquidation could make losses worse.

#### 7.5 Risk engine

Recommended initial testing limits:

| Parameter | Initial value |
| --- | --- |
| Maximum trade | 0.01 SOL |
| Maximum open positions | 2 |
| Maximum daily loss | 0.05 SOL |
| Maximum portfolio exposure | 0.1 SOL |
| Maximum slippage | 1% |
| Maximum copy wallets | 2 |
| Live mode | Disabled |

These are configurable engineering defaults, not validated trading parameters.

The risk engine uses actual confirmed balances, not cached dashboard values, and reserves enough SOL for fees and failed transaction costs.

### 8. Frontend architecture (Expo)

#### 8.1 Runtime and app facts

* Expo SDK 58, React Native 0.88, React 19.3, Reanimated 4.
* Expo Router with typed routes; app root is `src/app`.
* React Compiler is enabled in `app.json`; keep components pure and avoid manual memo hacks.
* New Architecture + Hermes (SDK default).
* Android-first. iOS can follow without architectural change.
* A development build (`expo-dev-client`) is required for notifications, OTA and native config. Expo Go is for early UI only.

#### 8.2 Route map

```text
src/app/
├── _layout.tsx                # root Stack, providers, auth guard
├── (auth)/
│   ├── _layout.tsx
│   ├── sign-in.tsx
│   └── sign-up.tsx
├── (tabs)/
│   ├── _layout.tsx            # bottom tabs
│   ├── index.tsx              # Dashboard
│   ├── scanner.tsx            # Scanner
│   ├── wallets.tsx            # Wallets
│   ├── strategies.tsx         # Strategies
│   ├── portfolio.tsx          # Portfolio
│   └── settings.tsx           # Settings
├── token/[mint].tsx           # Token detail
├── strategy/[id].tsx          # Strategy editor
├── order/[id].tsx             # Order / position detail
├── modal/
│   └── emergency-stop.tsx     # Confirmation modal
├── +not-found.tsx
└── +native-intent.tsx         # optional deep-link normalization
```

Rules:

* Routes and layouts only in `src/app`; components/hooks/services stay outside.
* Use `Stack.Protected` guards for auth and for live-mode screens.
* Deep links: `pumppilot://token/<mint>`, `pumppilot://strategy/<id>`. Push payloads carry the path, not the data.
* Use typed `router.push()` / `<Link>`; never build URLs by hand.

#### 8.3 Screen inventory

| Screen | Key content |
| --- | --- |
| Dashboard | Balance, realized/unrealized P&L, daily-loss indicator, bot status, active strategies, open positions, recent signals, emergency stop |
| Scanner | Live feed, filters, score/confidence, risk flags, quick paper-buy |
| Token detail | Metrics, score breakdown, holder distribution, creator history, chart, position |
| Wallets | Tracked wallets, score, win rate, P&L, copy config |
| Strategies | List, create/edit, mode switch, risk summary, enable/disable |
| Portfolio | Positions, lots, cost basis, exposure, trade history |
| Settings | Risk config, providers, notifications, security, session devices |
| Emergency stop | Confirmation, scope, effect summary |

#### 8.4 Data layer

* **TanStack Query** for server state: queries, mutations, cache invalidation, infinite feeds.
* **Zustand** for local UI state (filters, drafts, ephemeral selections) — not server truth.
* **Zod** at the boundary: parse every API/WS payload into a typed value. A malformed payload must fail closed, never render as a valid balance.
* API client: one `fetch` wrapper with base URL, bearer injection, timeout, retry only for idempotent requests, and error normalization.
* Persist the query cache to AsyncStorage for instant cold starts; mark stale data as stale in the UI.
* Offline: read-only. Disable order and strategy mutations; show last-synced time.
* Never store tokens in the query cache; keep the auth token in SecureStore and attach it per request.

#### 8.5 Realtime on Android

* Request `POST /realtime/ticket`, connect `wss://.../ws/v1?ticket=...`.
* Treat the socket as foreground-only. On `AppState` background/inactive, close it; on `active`, refetch then reconnect.
* Reconnect with capped exponential backoff and jitter; resubscribe with the last event sequence.
* Deduplicate events by `type + id + sequence`.
* Critical events are also delivered by push, so a dead socket is never the only signal.
* Refresh auth ticket before expiry; on 401 close and refresh tokens once.

#### 8.6 Push notifications

* `expo-notifications` + `expo-constants`; plugin in `app.json`.
* Android channel `trading` with high importance for fills/stops and `system` for lower-priority alerts.
* On sign-in, request permission, get the Expo push token and register `POST /devices` with platform, app version and locale.
* Send through the Expo Push API from the notification worker: `https://exp.host/--/api/v2/push/send`.
* Handle receipt errors and prune `DeviceNotRegistered` tokens.
* Tapping a notification opens the referenced route.
* Test on a physical Android device or an emulator with Google Play services.
* Permissions: Android 13+ runtime permission; respect denial and provide an in-app alert center instead.

#### 8.7 Secure storage and device hardening

* `expo-secure-store` for access/refresh tokens and a device id. Backed by Android Keystore.
* `requireAuthentication` on the refresh token where supported; always handle user cancellation as an auth-flow outcome.
* `expo-local-authentication` for an optional biometric unlock on app open.
* `expo-screen-capture` to block screenshots on portfolio/settings/emergency screens.
* Clear sensitive state on logout: SecureStore keys, query cache, Zustand stores.
* Do not enable Android auto-backup for secrets; SecureStore's plugin handles its own exclusion.
* No jailbreak/root detection is required for v1; revisit before live trading.
* OTA code signing for Expo Update (recommended) so only signed bundles run.

#### 8.8 UI and design system

* Reuse the existing foundation in this repo: `constants/theme.ts`, `themed-text`, `themed-view`, `use-theme`.
* Style with `StyleSheet` + tokens. Do not add Tailwind/shadcn — they are web-first.
* Dark premium trading interface: graphite/near-black background, arctic cyan and lime accents, compact numeric typography.
* Use `expo-image` for token logos with caching and placeholders.
* Use `expo-haptics` for order confirmation and emergency-stop feedback.
* Use Reanimated for list entrances and score changes; do not animate live prices on every tick.
* Charts: `victory-native` (Skia) for line/candlestick views, or a small custom Skia renderer. Never use `lightweight-charts` (DOM-only).
* Icons: `@expo/vector-icons` (Android-first). `expo-symbols` only where iOS is targeted.
* Fonts: `expo-font` + a bundled display face; keep numeric tabular alignment.
* Respect safe areas with `react-native-safe-area-context`; verify gesture navigation and predictive back.

#### 8.9 Recommended packages

| Package | Role |
| --- | --- |
| expo | SDK runtime |
| expo-router | File-based routing, deep links, typed routes |
| expo-dev-client | Development builds |
| react-native, react | UI runtime |
| react-native-reanimated | Animation |
| react-native-gesture-handler | Gestures |
| react-native-safe-area-context | Insets |
| react-native-screens | Native navigation |
| expo-notifications | Push notifications |
| expo-secure-store | Token storage |
| expo-local-authentication | Biometric unlock |
| expo-screen-capture | Screenshot protection |
| expo-updates | OTA updates |
| expo-image | Image loading/cache |
| expo-haptics | Tactile feedback |
| expo-constants, expo-linking | Config and deep links |
| expo-splash-screen, expo-system-ui, expo-status-bar | App shell |
| @tanstack/react-query | Server state |
| zustand | Local state |
| zod | Runtime validation |
| react-hook-form + @hookform/resolvers | Forms |
| victory-native + @shopify/react-native-skia | Native charts |
| react-native-svg | Small icons/visuals |
| @expo/vector-icons | Icons |
| @react-native-async-storage/async-storage | Query cache persistence |

#### 8.10 App configuration

Additions to `app.json` / `app.config.ts`:

```json
{
  "expo": {
    "scheme": "pumppilot",
    "android": {
      "package": "com.pumppilot.app",
      "permissions": ["android.permission.POST_NOTIFICATIONS"],
      "adaptiveIcon": {
        "backgroundColor": "#0B0D10",
        "foregroundImage": "./assets/images/android-icon-foreground.png",
        "backgroundImage": "./assets/images/android-icon-background.png",
        "monochromeImage": "./assets/images/android-icon-monochrome.png"
      }
    },
    "plugins": [
      "expo-router",
      "expo-notifications",
      [
        "expo-secure-store",
        {
          "configureAndroidBackup": true
        }
      ],
      [
        "expo-splash-screen",
        {
          "backgroundColor": "#0B0D10",
          "image": "./assets/images/splash-icon.png",
          "imageWidth": 96
        }
      ]
    ],
    "updates": {
      "url": "https://u.expo.dev/PROJECT_ID"
    },
    "runtimeVersion": {
      "policy": "fingerprint"
    }
  }
}
```

Notes:

* `runtimeVersion.policy: "fingerprint"` prevents OTAs from landing on incompatible native builds.
* Play Store requires a production AAB; internal testing can use an APK.
* Replace the Expo placeholder icons and splash art before any external distribution.
* If local API development needs plain HTTP on Android, enable cleartext **only** in a dev build; production is HTTPS/WSS only.

#### 8.11 Build and update strategy

`eas.json` profiles:

| Profile | Purpose | Output |
| --- | --- | --- |
| development | Dev client + Metro | APK, installed on a test device |
| preview | Internal QA against staging API | APK, internal distribution |
| production | Store release | AAB |

Channels: `development`, `preview`, `production`. Every production build has one channel; OTAs are published with `eas update --channel production`.

Policy:

* Native/permission/config changes require a new build. JS-only changes can ship as an update.
* Keep a rollback path: `eas update:rollback` to the previous good update.
* Do not OTA while a migration is mid-flight; the API and app must stay backward compatible for at least one release.
* Client code never contains trading logic, so an OTA can never change risk behavior. Risk lives on the server.

#### 8.12 Background behavior

* When the app is backgrounded or killed, the cloud continues scanning, executing and enforcing risk.
* The app must show a clear "monitoring in cloud" state rather than pretending to be live.
* Push notifications are the out-of-app channel for fills, exits and risk events.
* On foreground, reconcile by refetching positions and orders — never assume local state is current.

### 9. Repository structure

Use a monorepo so the mobile app, API, workers and adapters evolve together.

```text
pump-pilot/ (repo root)
│
├── apps/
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
│           │   ├── devices/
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
│   └── e2e/                        # Maestro flows
│
├── work/                           # scratch notes (not shipped)
├── docker-compose.yml
├── pnpm-workspace.yaml
├── turbo.json
├── src/                            # Expo app stays at repository root
├── assets/
├── app.json
├── eas.json
├── tsconfig.json
├── package.json
├── .env.example
└── README.md
```

Android-only decision: keep this Expo app and its package at the repository root. Add workspace configuration and backend boundaries without relocating the mobile source. The API, workers, and shared packages can live in their own directories.

#### 9.1 Development dependencies

| Area | Packages |
| --- | --- |
| Monorepo | pnpm, turbo |
| Mobile | expo, expo-router, expo-dev-client, react-native, react |
| Mobile native | reanimated, gesture-handler, safe-area-context, screens |
| Mobile services | expo-notifications, expo-secure-store, expo-local-authentication, expo-updates, expo-image, expo-haptics, expo-screen-capture |
| Mobile data | @tanstack/react-query, zustand, zod, react-hook-form |
| Mobile charts | victory-native, @shopify/react-native-skia |
| Backend | fastify, @fastify/cookie, @fastify/websocket |
| Validation | zod |
| Database | drizzle-orm, postgres |
| Queue | bullmq, ioredis |
| Solana | @solana/web3.js, @solana/kit where compatible |
| Pump | @pump-fun/pump-sdk, @pump-fun/pump-swap-sdk |
| Logging | pino |
| Monitoring | prom-client, OpenTelemetry, Sentry (optional) |
| Testing | jest-expo, @testing-library/react-native, vitest, supertest, fast-check, Maestro |
| Security | argon2, Fastify security plugins |

Install app packages with `npx expo install` so versions match SDK 58. Do not install every package at once; check the Pump SDK's compatibility with the chosen Solana transaction library and keep one canonical transaction representation inside the execution engine.

#### 9.2 Environment configuration

Mobile `.env` (public values only):

```env
EXPO_PUBLIC_API_URL=https://api.pumppilot.example
EXPO_PUBLIC_WS_URL=wss://api.pumppilot.example
EXPO_PUBLIC_SENTRY_DSN=
```

Server `.env.example`:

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

EXPO_ACCESS_TOKEN=
LOG_LEVEL=info
```

Rules:

* Anything prefixed `EXPO_PUBLIC_` is embedded in the app bundle and is public.
* Provider keys, signer credentials and Expo access tokens live only in server/EAS secrets.
* Use EAS environment variables per build profile so preview builds cannot hit the production API.
* Never commit `.env` or `google-services.json` secrets.

### 10. Trading execution design

#### 10.1 Native execution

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

#### 10.2 Transaction lifecycle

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

#### 10.3 Position accounting

A position contains:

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

For partial exits, account for individual entry lots. Include fees, slippage and priority costs in realized P&L.

The app displays these values as returned decimal strings. It does not recompute authoritative P&L.

### 11. Testing and reliability

Automated trading needs more than ordinary frontend tests.

| Test | What it proves |
| --- | --- |
| Unit tests (vitest) | Scoring and risk calculations |
| Adapter tests | Provider responses are normalized |
| API integration tests | Database and queue consistency |
| Transaction simulation | Correct instructions and account handling |
| Idempotency tests | No duplicate execution |
| Reconciliation tests | Correct balances and P&L |
| Failure injection | Recovery from RPC/provider outages |
| Security tests | Unauthorized trades are rejected |
| Load tests | Discovery streams don't overwhelm workers |
| Mobile component tests (jest-expo) | Critical screens render and validate input |
| Maestro E2E | Complete Android workflows |

#### Mobile test setup

* `jest-expo` preset + `@testing-library/react-native` for components, hooks and Zod schemas.
* Mock the API and WebSocket at the service boundary; do not mock React Query internals.
* Maestro flows in `tests/e2e` on an Android emulator or device with a development build.
* Test with the app backgrounded, offline, and with an expired token.
* Never test order placement against a real live wallet.

#### Critical test scenarios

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
* Push permission is denied; in-app alerts still work.
* App is killed while a position is open; push and refetch reconcile correctly.
* OTA update arrives mid-session; app remains consistent after reload.

Production rule: no live trade is considered successful merely because the API returned a transaction signature. Confirm the actual on-chain result.

### 12. Development milestones

#### Phase 1 — Foundation and Expo shell (3–4 days)

* Keep the Expo app at the repository root and add workspace configuration around it.
* EAS project, dev build and internal APK.
* Authentication with SecureStore sessions.
* Database and migrations.
* Expo Router shell with the six tabs and dark theme.
* Dashboard skeleton with mock data.

**Deliverable:** Installable Android development build showing the app shell.

#### Phase 2 — Solana and Pump data (4–6 days)

* RPC and WebSocket connections (server).
* New-token discovery and Pump/PumpSwap indexing.
* Token, wallet and metrics records.
* Scanner screen backed by the live API.
* Pull-to-refresh, pagination and empty/error states.

**Deliverable:** Live token scanner in the app.

#### Phase 3 — Intelligence (4–6 days)

* Token scoring and risk screening.
* Wallet analytics.
* GMGN integration feasibility.
* Axiom and Trojan research links (opened through `expo-linking` / in-app browser).
* Token detail screen with score breakdown.

**Deliverable:** Intelligence dashboard.

#### Phase 4 — Strategy engine (4–5 days)

* Strategy configuration and versioning.
* Sniper signal generation.
* Copy-trading rules.
* Automated exit conditions.
* Persistent state machine.
* Strategy editor forms with Zod validation.

**Deliverable:** Working strategy engine.

#### Phase 5 — Native execution (5–7 days)

* Pump bonding-curve executor.
* PumpSwap executor.
* Signing integration.
* Simulation and transaction confirmation.
* Position accounting.
* Order/position screens with paper-mode labeling.

**Deliverable:** Paper execution and testnet-compatible infrastructure where available.

#### Phase 6 — Risk and simulation (4–5 days)

* Risk engine and portfolio limits.
* Paper trading and historical replay.
* Emergency shutdown flow and confirmation modal.
* Push notifications for fills, stops and risk events.

**Deliverable:** Fully testable paper-trading bot on an Android dev build.

#### Phase 7 — Security and deployment (4–6 days)

* Production signer.
* Cloud deployment.
* EAS production build (AAB) and store listing.
* Expo Update channels and rollback drill.
* Database backup, monitoring and alerts.
* Security testing and token/session review.

**Deliverable:** Production-ready infrastructure and signed Android release.

#### Phase 8 — Controlled live release (3–5 days, plus observation time)

* Small-wallet deployment and strict trading limits.
* Internal distribution / Play internal testing.
* Execution verification and performance evaluation.
* Gradual feature activation.
* Live monitoring with the owner on call.

**Deliverable:** Live PumpPilot AI release.

Indicative engineering estimates, not guaranteed delivery dates. Provider approval, infrastructure access, security review, Play Store review and live-market testing may extend the schedule.

### 13. Deployment and operating costs

Keep infrastructure affordable until the system proves reliable.

| Resource | Initial recommendation |
| --- | --- |
| App distribution | Expo Build internal distribution (APK), then Google Play |
| OTA updates | Expo Update (free tier to start) |
| Push | Expo Push Service |
| API hosting | Small persistent cloud instance |
| Worker hosting | Persistent worker process |
| Database | Managed PostgreSQL |
| Queue/cache | Managed Redis |
| RPC | Solana RPC provider with WebSocket support |
| Data indexing | RPC initially; dedicated indexer as needed |
| Signing | Managed policy-based signing |
| Monitoring | Logs, metrics, error alerts, Sentry optional |
| Store account | One-time Google Play registration |

Potential infrastructure providers to evaluate:

* [Render](https://render.com)
* [Railway](https://railway.com)
* [Supabase](https://supabase.com)
* [Helius](https://www.helius.dev)
* [QuickNode](https://www.quicknode.com)

Do not assume free tiers support continuous WebSockets, production trading workloads or adequate uptime. Expo Build free minutes are limited; budget for build and update usage. Actual costs depend on RPC volume, indexing requirements, database usage and signer pricing.

#### 13.1 Release acceptance criteria

PumpPilot AI is ready for its first controlled live release only when:

* The development build installs and runs on Android.
* Authentication and SecureStore session handling pass testing.
* Token discovery works reliably.
* Pump.fun and PumpSwap venue detection works.
* Token scoring produces explainable results.
* Wallet analytics reconcile with on-chain history.
* Paper trades execute without duplicate orders.
* Position accounting includes fees and partial exits.
* Risk limits are enforced server-side.
* Emergency stop blocks new entries and is reachable in one tap.
* Push notifications arrive with the app killed.
* SecureStore and biometric unlock behave correctly.
* A signed production AAB installs from Play internal testing.
* An Expo Update reaches the installed app and can be rolled back.
* RPC failover and worker recovery work.
* Database backups and monitoring are operational.
* Live mode requires explicit, fresh authorization.
* Security review has no unresolved critical findings.

### 14. Implementation order — what to build first

Do not implement all integrations simultaneously.

**MVP, first target**

P0 — six essential components:

* Android-installable dashboard (Expo dev build).
* Secure auth and wallet registration.
* Pump.fun new-token scanner.
* Explainable AI token scoring.
* Paper trading and portfolio accounting.
* Risk-management and emergency-stop engine.
* Push alerts for fills and risk events.

Then expand:

* GMGN approved integration.
* Smart-wallet tracking.
* Automated copy trading.
* Native Pump.fun sniping.
* PumpSwap execution.
* Autonomous position management.

### 15. Official technical references

Primary sources for implementation:

| Technology | Documentation |
| --- | --- |
| Expo SDK 58 | https://docs.expo.dev/versions/v58.0.0/ |
| Expo Router | https://docs.expo.dev/router/introduction/ |
| Expo Router native tabs | https://docs.expo.dev/router/advanced/native-tabs/ |
| Push notifications | https://docs.expo.dev/push-notifications/overview/ |
| SecureStore | https://docs.expo.dev/versions/v58.0.0/sdk/securestore/ |
| Expo Update | https://docs.expo.dev/eas-update/introduction/ |
| Expo Build | https://docs.expo.dev/build/introduction/ |
| Monorepos | https://docs.expo.dev/guides/monorepos/ |
| Environment variables | https://docs.expo.dev/guides/environment-variables/ |
| E2E with Maestro | https://docs.expo.dev/guides/using-e2e/ |
| Pump programs | https://github.com/pump-fun/pump-public-docs |
| Pump SDK | https://www.npmjs.com/package/@pump-fun/pump-sdk |
| PumpSwap SDK | https://www.npmjs.com/package/@pump-fun/pump-swap-sdk |
| GMGN Agent API | https://docs.gmgn.ai/index/gmgn-agent-api |
| GMGN data API cooperation | https://docs.gmgn.ai/index/cooperation-api-data-crawling-ip-whitelist |
| Axiom | https://axiom.trade/ |
| Trojan on Solana docs | https://docs.trojanonsolana.com/ |
| Trojan Terminal docs | https://docs.trojan.com/ |
| Solana | https://solana.com/developers |
| Jupiter | https://station.jup.ag/docs |
| PostgreSQL | https://www.postgresql.org/docs/ |
| Fastify | https://fastify.dev/docs/latest/ |

Pump.fun's bonding curve and PumpSwap are separate trading environments. Check current program instructions and SDK versions at each integration release.

### 16. Project implementation checklist

PumpPilot development tracker — 0/27 completed:

- [ ] Create GitHub repository `pumppilot-ai`
- [ ] Initialize pnpm + Turborepo monorepo
- [ ] Keep the Expo app at the repository root while configuring the workspace
- [ ] Configure `app.json` (package id, scheme, plugins, permissions)
- [ ] Create the EAS project and a development build
- [ ] Implement authentication with SecureStore sessions
- [ ] Build the Expo Router tab shell and dark theme
- [ ] Add the API client, TanStack Query and Zod schemas
- [ ] Register for push notifications and store devices
- [ ] Set up Fastify backend
- [ ] Set up PostgreSQL and Drizzle migrations
- [ ] Configure Redis and BullMQ
- [ ] Implement the Solana RPC adapter
- [ ] Implement the Pump.fun discovery worker
- [ ] Implement PumpSwap discovery
- [ ] Build the token scoring engine
- [ ] Build the wallet intelligence engine
- [ ] Build the paper-trading executor
- [ ] Build position accounting
- [ ] Build the server-side risk engine
- [ ] Build the Android dashboard
- [ ] Confirm whether GMGN offers permitted zero cost read access before considering a data adapter
- [ ] Keep Axiom and Trojan as manual research references unless official developer APIs are verified
- [ ] Implement native transaction builders
- [ ] Integrate the secure transaction signer
- [ ] Add Maestro E2E flows and security/failure testing
- [ ] Deploy cloud services and produce a production AAB
- [ ] Enable controlled live trading

This checklist is an in-conversation tracker, not a persistent project-management integration.

### Final engineering recommendation

Build PumpPilot as an independent trading platform with three optional external intelligence integrations.

Do not make the app a wrapper around three other bots. Own the scanner, risk engine, transaction execution, accounting and strategy logic.

The Expo app is the cockpit: it displays, configures and confirms. It never signs, never stores keys and never becomes the reason trading stops.

The immediate next task is to scaffold the **Android-only** workspace around the existing root Expo app, adding the API (`apps/api`), workers, and shared packages without relocating the mobile app. Then configure EAS and ship the first Android development build with the app shell and authentication.

Keep live trading disabled throughout this first phase. This is not financial advice; validate execution and risk controls before exposing capital.
