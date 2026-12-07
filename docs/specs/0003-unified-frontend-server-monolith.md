# 0003. Unified frontend and server monolith

**Date**: 2026-12-07
**Status**: Proposed

## Summary

Keep the Expo app and its server routes in one TypeScript project, and run them in one persistent Node server. This avoids separate API and worker deployments while preserving the existing native app. The server connects only to PostgreSQL and Solana RPC.

## Context

> ⚠️ Premise note: A native Android or iOS app cannot be served by a backend at request time. A unified architecture means one codebase and one server deployment for web, API routes, and background processing, while native apps remain separately installed builds.

Pump Pilot already uses Expo SDK 58, Expo Router, and server web output. The current proposed architecture adds a Fastify API, separate workers, Redis, and workspace tooling, although none of those server components has been built. The product needs a backend for market data, paper trading, and account features, but its early scale does not justify multiple deployable services.

The approved server outbound network boundary allows PostgreSQL and Solana RPC only. Solana RPC is the sole exception to the earlier database only constraint, because it is needed to discover and verify on chain activity. Third party market data, hosted authentication, external telemetry, and notification services are not allowed.

## Options considered

### Option 1: Expo Router routes in one persistent Node server

Use the existing Expo Router app for web screens and API routes, with Expo Server’s Node adapter as the HTTP server. Run database backed jobs and the Solana listener in the same process.

**Pros**:
* Reuses the existing app framework and route structure.
* Keeps API handling, web delivery, and background work in one deployment.
* Avoids introducing Fastify, Redis, and separate worker services.

**Cons**:
* The server must run as a persistent Node process, not an edge function or scale to zero service.
* API routes and background jobs share a process and need clear module boundaries and shutdown handling.
* Native applications still need their own builds and must call the deployed server.

### Option 2: Fastify server alongside the Expo app

Keep Fastify for APIs and serve the Expo web build from the same Node deployment.

**Pros**:
* Fastify provides a mature API server with a broad plugin ecosystem.
* The API and mobile app can evolve with separate framework boundaries.

**Cons**:
* The project would maintain both Expo Router server routes and Fastify conventions unless one is deliberately excluded.
* Integrating the web build, background processing, and API server adds setup without a current scale or capability need.

### Option 3: Separate API and worker deployments

Use the current proposed workspace design with an Expo app, Fastify API, and separate workers.

**Pros**:
* API and worker processes can scale and restart independently.
* A worker failure does not have to stop API request handling.

**Cons**:
* The team must operate multiple processes, health checks, and deployments before a measured need exists.
* Redis and inter process coordination add infrastructure and failure modes.

## Decision

**Chosen option**: Option 1: Expo Router routes in one persistent Node server

Use Expo Router for the client and HTTP API, and use Expo Server’s Node adapter to serve them from one persistent Node process that also runs background work.

## Rationale

The existing app already uses Expo Router and server web output, and Expo SDK 58 includes the Node server adapter needed to host server routes. Reusing these avoids adding a second API framework for a product that has not yet established a need for separate services. Expo Hosting’s Worker runtime is not the deployment target because a persistent Node process is needed for ongoing Solana subscriptions and jobs.

The server process still needs explicit service boundaries. PostgreSQL will hold durable application state, job records, and ingestion checkpoints. The native app remains a client and never receives database credentials. These choices keep the runtime simple without treating a process restart as a data recovery strategy.

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript | The existing mobile project already uses strict TypeScript. |
| Client and routing | Expo SDK 58, React Native, and Expo Router | This preserves the existing native client and provides web screens and file based API routes. |
| HTTP server | Expo Server Node adapter | It runs Expo Router server routes in a full Node process without a second HTTP framework. |
| Server code | API route handlers in `src/app/api/`, with services and workers in `src/server/` | Route files remain thin while database and domain logic stay out of client modules. |
| Client real time | A WebSocket upgrade handler on the same Node HTTP server | It supports the existing foreground socket requirement without a separate service; ticket and event contracts stay in the market feature design. |
| Primary database | PostgreSQL with Drizzle ORM | Relational data and durable job records can share one database and migration path. |
| Background jobs | PostgreSQL job table with transactional claims and leases | It avoids Redis until job throughput proves a separate queue is necessary. |
| Chain data | Direct Solana HTTP and WebSocket RPC | It is the only permitted non database outbound service and provides the canonical chain data source. |
| Authentication | A self hosted, established authentication library, selected by a separate authentication decision | It avoids custom authentication and hosted identity calls while leaving the exact library to the auth design. |
| File storage | None for the initial product | There is no current user file requirement, and remote storage would add another outbound service. |
| Hosting | One persistent Node container or managed Node service with PostgreSQL | It supports server routes, long lived RPC subscriptions, and background jobs in one deployment. |
| Observability | Structured logs to standard output and local health endpoints | It supports operations without sending telemetry to an external service. |
| Package management | Existing root npm project | A single deployable app does not need workspace orchestration. |

## Runtime and network contract

* Web pages and Expo Router API routes are served from the same Node process. API route handlers use the framework’s request and response types.
* Native builds call the server’s configured public origin over HTTPS. They do not connect to PostgreSQL or Solana RPC directly.
* Server only modules, database credentials, authentication secrets, and RPC configuration stay outside client imports and client bundles.
* The server bootstrap attaches the WebSocket upgrade handler to the same Node HTTP server. The existing ticket flow authorizes foreground client connections, and socket payloads, sequence recovery, and reconnect behavior remain owned by the market feature design.
* Server outbound connections are limited to PostgreSQL and configured Solana RPC endpoints. Do not add hosted authentication, third party market data APIs, telemetry, email, push, or remote file storage under this decision.
* Solana ingestion writes normalized events and its durable checkpoint to PostgreSQL before publishing data to application reads. Processing must be idempotent, using stable chain event identifiers so a retry does not duplicate records.
* Database backed jobs are claimed transactionally and use a lease or equivalent recovery mechanism. A process restart must allow expired work to be claimed again.
* Liveness reports whether the Node process is running; readiness reports whether it can serve database backed requests. On shutdown, stop claiming work, release leases, close RPC subscriptions, and drain HTTP and socket connections.
* Keep one server instance for the initial deployment. If more instances are later required, database leases must prevent duplicate chain listeners and job ownership before scaling out.
* HTTP API routes handle ordinary reads and commands. The WebSocket endpoint handles foreground real time updates on the same server and must not add a hosted streaming service.

## Consequences

**Positive**:
* One codebase and one persistent server deployment own the web output, API routes, and background processing.
* PostgreSQL is the only application database and job coordination service.
* Native and web clients use the same authentication and API rules.
* Chain data is sourced directly rather than through a market data vendor.

**Negative / tradeoffs**:
* The server cannot use a runtime that suspends or terminates idle processes while Solana subscriptions or jobs are active.
* A process failure affects both API handling and background work until the server restarts.
* PostgreSQL job processing and chain recovery need careful locking, idempotency, and monitoring.
* Solana RPC is an external dependency and must be configured and monitored, although it is the only permitted external data service.
* A single server can become a resource bottleneck; splitting it is deferred until measurements show a real need.

**Neutral**:
* Android and iOS continue to ship as separately installed native builds.
* The specific hosting provider remains open, but the service must support a persistent Node process and the existing zero cost development constraint.
* Live transaction signing is not enabled by this architecture. Its key custody and signing model require a separate security decision.

## Follow-up

* [ ] Select the self hosted authentication library and session design in a separate decision.
* [ ] Define the WebSocket ticket, event, and recovery contracts in the market feature design before implementation.
* [ ] Confirm a persistent Node hosting target that fits the project’s cost constraint.
* [ ] Discover an Expo Server implementation skill later if one is needed; discovery was skipped while the user was unavailable.
* [ ] Update the workspace scope and related work notes to match this decision after it is confirmed.

## References

**Project sources** (verifiable, in this repo):
* `AGENTS.md` and `package.json`, which record the existing Expo SDK 58 and TypeScript stack.
* `app.json`, which already selects server output for web.
* `docs/specs/0001-workspace-and-build-setup.md`, the superseded proposal for separate API and worker services.
* `work/architecture.md`, which recommends direct on chain ingestion as the canonical market data source.

**Practices & standards**:
* Modular monolith design, keeping domain modules separate inside one deployable process.
* Idempotent event processing and durable checkpoints for recoverable ingestion.
* Database backed job claims with leases before adding a separate queue service.

**Links** (web verified only, `sources+links` level only):
* Expo SDK 58 API routes: https://docs.expo.dev/versions/v58.0.0/router/web/api-routes/
* Expo SDK 58 server rendering: https://docs.expo.dev/versions/v58.0.0/router/web/server-rendering/
* Expo Server Node adapter: https://docs.expo.dev/versions/v58.0.0/serve/introduction/
* Expo Hosting runtime: https://docs.expo.dev/versions/v58.0.0/eas/hosting/introduction/
