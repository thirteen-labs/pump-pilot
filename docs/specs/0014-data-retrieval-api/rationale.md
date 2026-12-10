# 0014. Data retrieval API, decision record

Build spec: [index.md](index.md) · Verify steps: [verify.md](verify.md)

## Context

> ⚠️ Premise note: the topic names an API, but the real decision is the whole read path. If we specify only server endpoints, the client will keep inventing its own cache, retry, and error behavior. That is already happening. The scanner hook tracks four refs to guard overlapping requests, and the health and Status screens each shape errors differently. The right framing is one shared read contract that the server and every screen agree on.

The app already has a working read path. `GET /api/tokens` returns a cursor page of tokens and `GET /api/tokens/:mint` returns one token. Both validate input and output with Zod. The server reads `market_tokens` through Drizzle and runs in the same Node process as the web build. The client has a fetch wrapper in `src/features/market/api.ts` and a hook in `src/hooks/useDiscover.ts` that handles loading, refresh, paging, search, time filters, and errors.

What is missing is the behavior around that path. A cold start always shows a spinner. A failed refresh can replace a good feed with an error. There is no single error shape that other screens can rely on. Paging and filter state live in one hook, so the next screen copies the hook rather than the contract. The planned scanner, detail, health, and Status reads will multiply this work unless the pattern is settled now.

The constraints are tight. The app is Android first with no paid services during development. Secrets stay on the server. The client never touches PostgreSQL. Money values are strings, not floats. The project builds by Tracer Bullet, so the first slice must run through every layer before breadth grows. Expo SDK 58 is installed, and native API details must be checked against versioned docs before code is written.

## Options considered

### Option 1: Fix the current hook in place

Keep the hand written `useDiscover` hook and add snapshot loading, retry, and stale labels to it. Keep the market fetch wrapper as the only client.

**Pros**:
- No new dependency, and the smallest first change.
- The existing hook already handles abort and dedupe, so the work is additive.

**Cons**:
- Concurrency is already tracked with four refs, and each new behavior adds more of the same bookkeeping.
- Every new screen would copy the hook rather than a contract, which is how the current divergence started.

### Option 2: Strangle the hook with a shared persisted query layer

Add TanStack Query with its persistence client as the server state layer. Keep the fetch wrapper but move it into one shared service with the error envelope. Use `useInfiniteQuery` with a page cap, and persist the query cache with a schema buster and an age limit instead of writing a separate snapshot document. Leave the old hook in place until the screen is cut over, then remove it. (basis: your `AGENTS.md` Tracer Bullet rule, the installed expo-data-fetching skill, and spec 0007)

**Pros**:
- Background refresh, request dedupe, the loading versus fetching distinction, and stale age come from the library instead of refs.
- Persistence, schema versioning, and expiry come from the persistence client, so there is one cache rather than two.
- One error shape and one wrapper can be used by every read screen.
- The cutover is incremental, so the working scanner stays usable throughout.

**Cons**:
- Adds two JavaScript packages and a provider to the root layout.
- Restoring the cache is asynchronous, so the app needs a hydration gate before first paint.

### Option 3: Replace the server boundary first

Introduce Fastify and move every read behind it before touching the client.

**Pros**:
- Gives one formal place for validation, rate limits, and shared response shapes.
- Matches the long term monorepo direction in the planning docs.

**Cons**:
- Spec 0003 that proposes this is still Proposed and not ratified.
- It doubles the server boundary before the read path is proven, which works against Tracer Bullet.
- It does not by itself fix cached first paint or stale labels on the client.

## Rationale

The current hook works, but its complexity is growing in the wrong place. It tracks an abort controller, a page controller, a request id, two boolean refs, and three loading states by hand. The chosen behavior adds stale labels, retries, and hydration on top. TanStack Query already owns those concerns and gives a clean distinction between first load and background refresh, which the expo data fetching skill calls out as a common source of wrong empty states. Adding it is cheaper than continuing to extend the hook. (basis: the installed expo-data-fetching skill, four screen states rule)

The persistence layer uses `expo-sqlite/kv-store` because the app already uses that exact pattern in `src/features/settings/appearance-storage.ts`. A small adapter with get, set, and remove methods is enough. The persistence client owns schema versioning through a buster, expiry through a 60 second age limit, and safe discard of malformed state, which removes a hand written snapshot format and its delete path. (basis: your `AGENTS.md` reuse rule, the installed expo-data-fetching skill, and the existing appearance storage code)

We keep the Expo Router API routes rather than introducing Fastify. Spec 0003 is still Proposed, and changing the server boundary while changing the client would prove two things at once. The existing routes already validate input and output with Zod, so they are good enough for the thin thread. The Fastify move belongs with the API foundation decision, not here. (basis: spec 0003 and spec 0004)

## References

**Project sources** (verifiable, in this repo):

- `AGENTS.md`: Expo SDK rules, Tracer Bullet build approach, reuse and simplicity rules
- `docs/scope/index.md` and `docs/scope/market.md`: public Discover scope and token scanner status
- `docs/specs/0003-unified-frontend-server-monolith.md`: proposed server boundary
- `docs/specs/0004-market-discovery-worker.md`: assumed paginated token API surface
- `docs/specs/0007-token-scanner.md`: current scanner contract and failure states
- `.agents/skills/expo-data-fetching/SKILL.md`: four screen states, typed errors, cancellation, retry guidance, and query persistence for offline support
- `src/features/market/api.ts`, `src/hooks/useDiscover.ts`, `src/features/settings/appearance-storage.ts`: current read path and reusable storage pattern

**Practices & standards**:

- Tracer Bullet vertical slices
- Stale while revalidate
- Boundary validation with Zod
- AbortController cancellation and idempotent GET retries with backoff
- Four screen states: loading, error, empty, and content
