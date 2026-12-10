# 0014. Data retrieval API

**Date**: 2026-12-09
**Status**: In Progress

## Summary

This decision defines one read path from the server to the screen. The server keeps returning validated token pages, the client keeps one shared fetch wrapper and error shape, and a persisted query cache lets the feed appear before the network answers. The goal is a feed that feels instant, stays useful when requests fail, and gives every later screen the same pattern to copy. Building it this way proves one path end to end before adding more read surfaces.

## Requirements

**User stories**:

- As a trader, I want the token feed to appear immediately on a cold start so I can look at the last known tokens while fresh data loads.
- As a trader, I want refresh and paging to keep what I already have so a slow or failed request never wipes my screen.
- As a trader, I want search and time filters to work on the tokens I have loaded so I can find one without waiting on the server.
- As a trader, I want failures to explain themselves so I know whether the data is old or the server is down.

**Acceptance criteria**:

- **AC-1**: After the persisted cache restores, the feed paints cached tokens and a last synced time before the first network request completes.
- **AC-2**: A successful refresh refetches only the first page, merges new mints into the loaded pages, and keeps the scroll position. Cache writes happen without extra client code.
- **AC-3**: Paging uses the opaque cursor from the last loaded page, appends only pages whose mints are not already loaded, and stops when `nextCursor` is null. At most eight pages are kept, and dropping old pages never moves the cursor.
- **AC-4**: Search, time, and sort state live in Zustand. Filters apply only to loaded items, use a 200 ms search debounce, and recompute when a generation counter changes on refresh or cursor reset.
- **AC-5**: A network error, a malformed body, a non 200 response, and an offline state each keep the last good feed visible, label it stale, and offer a manual retry. Only `NETWORK_ERROR` and `REQUEST_TIMEOUT` count as offline.
- **AC-6**: An invalid or expired cursor is answered with `INVALID_CURSOR`, including an empty page requested with a cursor. The client clears the cursor and refetches the first page while keeping loaded items.
- **AC-7**: The list and detail endpoints share one Zod contract with the client, and the detail screen renders only validated values that it uses.
- **AC-8**: Every failed response uses `{ error: { code, message } }`. The wrapper parses that envelope before the success schema and turns it into one `ApiError` carrying code and status. `MarketApiError` becomes an alias, so the app has one error type.
- **AC-9**: A cache version mismatch, a malformed persisted payload, or an expired entry is discarded by the persister and the feed starts empty without a crash.

## Decision

**Chosen option**: Option 2, strangling the hook with a shared persisted query layer.

Add TanStack Query with its persistence client for server state, keep a thin fetch wrapper validated with Zod in one shared service, and back the persister with the existing `expo-sqlite/kv-store` pattern. Use a schema buster and a 60 second age limit instead of a hand written snapshot document. Keep the current hooks until the screen is cut over, then delete them. Keep the Expo Router API routes as the server surface for this slice. (basis: your `AGENTS.md`, the installed expo-data-fetching skill, and spec 0007)

**Implementation skills**: `expo-data-fetching` (`expo/skills`, `.agents/skills/expo-data-fetching/`) · `expo-overview` (`expo/skills`, `.agents/skills/expo-overview/`)

## Feature design

**Data model sketch**:

| Entity | Location | Key | Fields and rules |
|---|---|---|---|
| `market_tokens` | PostgreSQL, existing | `mint` text primary key | `name`, `symbol`, `creator`, `metadataUri`, `createdAtSeconds`, `firstSeenAt` timestamptz, `firstSeenSlot` bigint. Index on `firstSeenAt desc, mint desc`. |
| `market_events` | PostgreSQL, existing | `signature` plus `eventIndex` | `mint` references `market_tokens.mint`, `slot`, `eventType`, `processedAt`. Provenance only, never returned by a read endpoint. |
| Persisted query cache | Client key value store, new | `pumppilot.query.cache` | Query client state written by the persistence client. Buster `pumppilot.feed.v1`, age limit 60 seconds. No custom document format and no separate sync field. |
| Feed query | Client memory | `['market', 'tokens']` | `useInfiniteQuery` result with pages of tokens, `nextCursor`, and `dataUpdatedAt`. `maxPages` 8 keeps at most 200 tokens by dropping the oldest pages from the front. |

`market_events.mint` points to `market_tokens.mint`, many events to one token. The persisted cache has no database relationship. It holds query results, not a second token store. No PostgreSQL migration is required.

**State transitions**:

The root layout waits for cache restore, then renders. The feed moves through `empty` → `pending` → `fresh` → `stale` → `fetching` → `fresh`. Stale comes from the 60 second age limit, not from a hand written timestamp. A failed first load goes to `error` with no content. A failed later fetch keeps content, shows an inline notice, and offers manual refetch. During `fetching` the screen shows existing content with a quiet sync indicator, not a stale label. A buster mismatch or malformed cache is discarded by the persister and the feed starts empty.

**Client error codes**:

- Offline means `NETWORK_ERROR` or `REQUEST_TIMEOUT`. Both arise before a response reaches the client.
- Server unavailable means a 503 with `MARKET_UNAVAILABLE`. It is stale, not offline, and is retryable.
- Configuration and validation failures are `API_NOT_CONFIGURED`, `INVALID_API_URL`, `INSECURE_API_URL`, `INVALID_QUERY`, `INVALID_CURSOR`, `INVALID_MINT`, and `INVALID_RESPONSE`. None is offline and none is retried automatically.

**Retry policy**:

The wrapper retries only `NETWORK_ERROR`, `REQUEST_TIMEOUT`, and a 503 with `MARKET_UNAVAILABLE`. It makes at most two retries with exponential delay of 250 ms times two to the attempt number, full jitter, and a 2 second cap. TanStack Query sets `retry: false` so retries are not doubled. A manual retry calls `refetch`, and during `fetching` the user can still scroll the loaded pages.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/tokens` | GET | `limit` 1 to 100, default 25; `cursor` opaque base64url | `{ tokens: MarketToken[], nextCursor: string or null }` | public | 400 `INVALID_QUERY`, 400 `INVALID_CURSOR` for a bad or expired cursor including an empty page requested with a cursor, 503 `MARKET_UNAVAILABLE` |
| `/api/tokens/:mint` | GET | `mint` base58, 32 to 44 characters | `MarketToken` | public | 400 `INVALID_MINT`, 404 `TOKEN_NOT_FOUND`, 503 `MARKET_UNAVAILABLE` |
| `/api/health/live` | GET | none | `{ status: 'ok' }` | public | none |
| `/api/health/ready` | GET | none | `{ status: 'ready' }` | public | 503 `NOT_READY` |

All failures use `{ error: { code, message } }`. Both token routes and the readiness route already follow this shape. The liveness route has no failure path.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Render a feed card | `mint`, `name`, `symbol`, `firstSeenAt`, `firstSeenSlot` | `market_tokens` columns returned by `/api/tokens`, parsed by `MarketTokenSchema` in `src/features/market/contracts.ts`. Other fields stay in the contract but are not displayed in this slice |
| Show last synced time | `dataUpdatedAt` | Query state from the last successful page fetch, formatted on device |
| Build the next page | `nextCursor` | Server encodes the last row `firstSeenAt` and `mint` into base64url, read from the last loaded page |
| Label the feed stale | `stale` flag | Derived from `dataUpdatedAt` against the 60 second age limit, or from a failed fetch |
| Label the feed offline | `offline` flag | Error code is `NETWORK_ERROR` or `REQUEST_TIMEOUT` only, as defined in Client error codes |
| Filter by time | selected window and now | Zustand filter state plus device clock. Windows are all, hour, and day. Search debounce is 200 ms |
| Filter generation | `feedGeneration` number | Zustand counter incremented on refresh and cursor reset, so old page results cannot render |
| Cap loaded pages | 8 pages, 25 tokens each | `maxPages` option on `useInfiniteQuery`. Old pages drop from the front, so the tail cursor stays valid |
| Render token detail | same fields as a feed card | `/api/tokens/:mint` parsed by `MarketTokenSchema` |
| Report an error | `code`, `status`, message | Server envelope parsed by `ApiErrorSchema` before the success schema, normalized into `ApiError`. Status is 0 before a response exists |

**Key invariants**:

- No value reaches a screen unless it passed the Zod contract on that side of the boundary.
- The persistence client is the only writer of the cache. The app never hand writes a snapshot document.
- A mint appears at most once across all loaded pages.
- At most eight pages are loaded. Pages drop from the front, so the cursor always points to the last loaded token.
- A refresh refetches only page zero and keeps the other pages and the scroll position.
- The wrapper parses the error envelope before the success schema and preserves the server code.
- Retries apply only to the three retryable codes, at most two times, with jitter. Mutations never retry silently.
- `EXPO_PUBLIC_API_URL` is the only client setting, and it must be HTTPS outside local development.

**Security model**:

Token and health reads are public, matching the scope decision that Discover is public. Account, strategy, and order reads stay behind a session when they are designed. The client never connects to PostgreSQL or Solana RPC. Database and RPC URLs stay in server environment variables. No secrets go into `EXPO_PUBLIC_` values. Rate limits on public reads are a production follow up, not part of this slice.

**Configuration required**: No new environment variables. The existing `EXPO_PUBLIC_API_URL` is reused. Client constants live in code: `REQUEST_TIMEOUT_MS` 10,000 enforced with an AbortController timer, `MAX_RETRIES` 2, `RETRY_BASE_MS` 250, `RETRY_CAP_MS` 2,000, `CACHE_MAX_AGE_MS` 60,000, `MAX_PAGES` 8, `PAGE_SIZE` 25, `SEARCH_DEBOUNCE_MS` 200, the buster `pumppilot.feed.v1`, and the cache key `pumppilot.query.cache`.

**Critical test scenarios**:

- Persisted cache restores before first paint, and the feed shows cached tokens and synced time while the fetch is still pending, verifies **AC-1**
- Refresh refetches page zero, merges new mints, and leaves scroll unchanged, verifies **AC-2**
- Two pages with the same mint append once, and a ninth page drops the oldest without changing the tail cursor, verifies **AC-3**
- A new generation blocks old page results, and search plus a time filter show only loaded items inside the window, verifies **AC-4**
- A network error, a malformed body, and a 503 each keep content and offer retry. `API_NOT_CONFIGURED` is not labeled offline. A request past 10 seconds aborts, verifies **AC-5**
- Corrupted or expired cursor returns `INVALID_CURSOR`, including an empty page with a cursor, and the client keeps loaded items while refetching page zero, verifies **AC-6**
- Detail response with a wrong field type is rejected before render, verifies **AC-7**
- Error body missing `code` produces `ApiError` with code `UNKNOWN` and status 0, and `MarketApiError` is the same class, verifies **AC-8**
- A persisted cache with a different buster, malformed JSON, or an expired age is discarded and the feed starts empty, verifies **AC-9**

## Build plan

The project uses Tracer Bullet. The first slices prove a single read from the database to a rendered card, then thicken that same path. The server schema needs no migration in this slice.

1. Add the shared request wrapper in `src/services/data-api.ts` with the 10 second AbortController timeout, envelope before schema parsing, the defined error code universe, and the bounded retry policy. Export one `ApiError` and make `MarketApiError` an alias. Keep `MarketTokenSchema` and `MarketTokenPageSchema` as the one contract, and make both token routes return the shared envelope including `INVALID_CURSOR` for an empty page with a cursor. satisfies **AC-5**, **AC-7**, **AC-8**
2. Add TanStack Query and its persistence client. Write a small persister with get, set, and remove backed by `expo-sqlite/kv-store`, reusing the pattern in `src/features/settings/appearance-storage.ts`. Wire `PersistQueryClientProvider` with buster `pumppilot.feed.v1`, 60 second max age, and a root layout hydration gate. satisfies **AC-1**, **AC-9**
3. Write `useMarketTokens` with `useInfiniteQuery`, `maxPages` 8, page size 25, and `retry: false`. Use `refetchPage` so refresh touches only page zero, and deduplicate mints across pages. satisfies **AC-1**, **AC-2**, **AC-3**
4. Handle `INVALID_CURSOR` by clearing cursor state and refetching page zero while keeping loaded pages. satisfies **AC-3**, **AC-6**
5. Move search, time, and sort state plus the generation counter to Zustand. Keep the 200 ms debounce and the all, hour, and day windows. satisfies **AC-4**
6. Route the token detail screen through the shared client and `MarketTokenSchema`. satisfies **AC-7**
7. Add the stale label, offline label, quiet fetching indicator, and manual retry to the feed and detail screens, including empty and first load states. satisfies **AC-5**
8. Remove the superseded parts of `useDiscover` once the screen is fully on the query hook. satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
9. Add unit tests for timeout, envelope parsing, retry counts and jitter bounds, offline code mapping, buster and age discard, page dedupe and front drop, and generation gating. Then run lint, typecheck, and the logic suite. satisfies **AC-1** through **AC-9**

## Migration plan

**Strategy**: no server migration. The client cache is versioned and disposable.

**Phases**:

1. Ship the shared wrapper, query provider, and persister alongside the current hook.
2. Cut the Discover screen over to the query hook and confirm the feed behaves under failure.
3. Delete the superseded hook code.

**Rollback**: remove the query provider and restore the previous hook import. A buster change discards old cache data, so no manual cleanup is needed.

**Risks**: local storage quota on a device, a buster change that discards more than intended, and a brief period with two caches during cutover.

## Consequences

**Positive**:
- The feed appears on a cold start and stays visible when requests fail.
- One error shape and one fetch wrapper can be reused by health, Status, detail, and later account screens.
- The hand written concurrency refs in the scanner hook go away.
- Persistence, expiry, and schema versioning come from the query client, with no custom snapshot format.
- The thin thread proves the full path before any new read surface is added.

**Negative / tradeoffs**:
- Adds TanStack Query and its persistence client as dependencies, plus a provider at the app root.
- Restoring the cache is asynchronous, so the root layout needs a gate before first paint.
- Cached data can be up to 60 seconds old, and staleness must be shown honestly.
- At most eight pages are kept, so a user cannot scroll back past 200 tokens without refetching.
- Search, time, and sort filters stay on device, so they cannot use server state when the feed grows large.

**Neutral**:
- The PostgreSQL schema is unchanged.
- Spec 0004 still carries an unratified assumption about this API surface.
- Native API details for `expo-sqlite/kv-store` must be checked against SDK 58 docs before implementation.

## Follow-up

- [ ] Link this spec to a buildable scope feature, or enroll one, since no scope row currently points here
- [ ] Ratify spec 0004, whose assumed paginated token API this design builds on
- [ ] Add a modest rate limit to public read endpoints before any release beyond local development
- [ ] Check the `expo-sqlite/kv-store` API against the SDK 58 docs before writing the persister
- [ ] Design realtime market updates in its own spec, since this one covers reads only

Decision record: [rationale.md](rationale.md) · Verify steps: [verify.md](verify.md)
