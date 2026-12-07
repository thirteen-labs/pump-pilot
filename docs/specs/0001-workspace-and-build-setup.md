# 0001. Workspace and build setup

**Date**: 2026-12-06
**Status**: Superseded by [0003](0003-unified-frontend-server-monolith.md)

## Summary

Pump Pilot will use a pnpm and Turborepo monorepo while keeping the Expo Android app at the repository root. Fastify API code will live in `apps/api`, with workers in `workers` and shared code in `packages`.

For development, the API and workers run locally or in Docker Compose at no infrastructure cost. Managed serverless and persistent containers remain production options, not development requirements.

## Context

The repository already contains a working Expo SDK 58 shell. It has React Native, Expo Router, strict TypeScript, theme helpers, and a basic home screen.

The product also needs a Fastify API, workers, PostgreSQL, Redis, shared types, infrastructure configuration, and Android build tooling. These parts should evolve together without becoming a collection of unrelated repositories.

> Premise note: A serverless container is suitable for request based API traffic, but it is a poor default for continuous Solana subscriptions and worker processes. This decision uses serverless containers only for the API and persistent containers for workers.

The development environment must remain on free tools. It must not require paid cloud infrastructure or a Google Play account.

## Requirements

**User stories**:
- As a developer, I want one workspace that installs and runs every product layer so that changes are repeatable.
- As a mobile developer, I want the existing Expo app to remain at the repository root so its current routes and tooling keep working.
- As an operator, I want independent API and worker runtime settings so failures remain isolated.

**Acceptance criteria**:
- **AC-1**: A fresh checkout installs from `pnpm-lock.yaml`, records the pnpm and Node engine versions in workspace configuration, and runs the documented root build, test, lint, and typecheck tasks through Turborepo.
- **AC-2**: The Expo app starts from the repository root, keeps the existing routes and theme, resolves the `@/*` alias, and starts with one documented Expo command.
- **AC-3**: The API starts from `apps/api`, serves `GET /health` with HTTP 200 JSON, and uses separate readiness and liveness checks.
- **AC-4**: Discovery, strategy, execution, risk, and notification behavior runs in deployable worker packages with named entrypoints, graceful shutdown, and restart safe queue handling.
- **AC-5**: Expo EAS defines development, preview, and production profiles, and a documented local Android build produces an installable artifact with the agreed package identifier.
- **AC-6**: Environment values are separated by local, preview, staging, and production settings, and one `.env.example` plus an environment schema documents required and secret variables.
- **AC-7**: Neon PostgreSQL uses a pooled runtime URL and direct migration URL, and the migration command runs before API or worker deployment.
- **AC-8**: Redis BullMQ queues use named job schemas, retry and backoff rules, idempotency keys, duplicate handling, retention, and explicit outage behavior.
- **AC-9**: The root workspace exposes lint, strict typecheck, Expo dependency check, unit test, integration test, and Android build commands with pass or fail exit codes.

## Options considered

### Option 1: pnpm and Turborepo monorepo with the mobile app at root

Keep the existing Expo app and its package at the repository root. Add the API under `apps/api`, workers under `workers`, and shared code under `packages`, with workspace aware commands and a task cache.

**Pros**:
- Shared types and validation stay aligned.
- One checkout gives mobile and backend developers the full system.
- Turborepo makes focused builds and test commands practical.

**Cons**:
- Initial workspace configuration is more work.
- Expo and Node backend dependencies need separate package boundaries.

### Option 2: Keep all code at the repository root without workspace tooling

Keep the mobile app, API, and workers as ordinary folders without pnpm workspace boundaries or Turborepo task orchestration.

**Pros**:
- Requires less migration work for the current app.
- Simpler initial package layout.

**Cons**:
- Product boundaries become weaker.
- Separate deployable packages need custom tooling as the project grows.

### Option 3: Build only the Expo app first

Keep the mobile app as a standalone repository for now and delay backend workspace setup.

**Pros**:
- Fastest short term setup.
- Least initial infrastructure.

**Cons**:
- Shared contracts and provider logic cannot evolve in one place.
- Later migration to a monorepo repeats package and path changes.

## Decision

**Chosen option**: Option 1: pnpm and Turborepo monorepo

Use pnpm workspaces and Turborepo. Keep the Expo app, its `package.json`, and `src/` at the repository root. Create `apps/api` and keep workers and shared packages in separate workspace boundaries.

## Rationale

Pump Pilot is one product with shared trading types, database access, provider adapters, risk rules, and mobile contracts. A monorepo makes those dependencies visible and reduces contract drift. Keeping the current Expo app at the root avoids an unnecessary app path migration while the API and worker boundaries are added.

The team is small and should not operate Kubernetes or a distributed microservice platform yet. The modular monolith pattern keeps deployment understandable while still separating API and worker processes.

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Monorepo | pnpm workspaces with Turborepo, with the Expo app package at the repository root | It provides shared package management, task orchestration, and filtering without moving the app or adopting Kubernetes. |
| Mobile language | TypeScript | It matches the existing Expo app and strict mode settings. |
| Mobile framework | Expo SDK 58 and React Native 0.88 | It preserves the working app and supports Android development builds. |
| Mobile routing | Expo Router | It provides typed file based routes and protected layout support. |
| API framework | Fastify modular monolith | It offers low overhead, strong plugins, and a clear module structure. |
| API runtime | Local Node process or Docker for development | It provides a $0 runtime before cloud deployment is approved. |
| Worker runtime | Local process or Docker Compose for development | It supports continuous polling, WebSocket subscriptions, and restart recovery at no infrastructure cost. |
| Primary database | Local PostgreSQL or Neon Free for development | It provides a $0 development database before production scale is measured. |
| Database access | Drizzle ORM | It gives typed CRUD with migrations and allows SQL for complex reporting. |
| Cache and queue | Redis with BullMQ | It separates ephemeral cache and job work from durable PostgreSQL state. |
| Authentication | A proven hosted or library based session system | Authentication must use secure refresh, rotation, and account isolation rather than custom crypto. |
| Search | PostgreSQL full text search first | Search needs are not established enough to justify a separate search engine. |
| File storage | Object storage only if uploaded files become a requirement | The initial product has no user file upload requirement. |
| Mobile build | Expo EAS with local Android fallback | EAS is the primary build system while local builds remain available for debugging. |
| Observability | Structured logs with Sentry | It provides application traces and error tracking from day one. |
| Hosting | Local Docker Compose, with managed containers deferred | It keeps development free and avoids infrastructure work before the product is usable. |

## Consequences

**Positive**:
- One repository keeps mobile, API, worker, and provider contracts aligned.
- The app keeps using its existing root package, theme, and route structure.
- API and worker processes can be deployed and observed independently.
- Neon pooling and Drizzle migrations give the data layer clear runtime boundaries.

**Negative**:
- The first setup must add workspace configuration and update package scripts without relocating the mobile app.
- Serverless API instances need database pooling and may cold start.
- Persistent workers need their own runtime, health checks, and restart operations.
- Hybrid EAS and local Android builds add two supported workflows.

**Neutral**:
- Native modules require binary builds and cannot rely only on OTA updates.
- The monorepo is not microservices. It may evolve later if a real bottleneck appears.
- Single region deployment is sufficient until scale or reliability needs prove otherwise.

## Follow-up

- [ ] Choose the specific managed serverless container provider during implementation.
- [ ] Choose the managed Redis provider during implementation.
- [ ] Choose the hosted secret or signing service before live execution.
- [ ] Capture the workspace conventions in the project context after the scaffold exists.
