# 0011. Status center

**Date**: 2026-12-08
**Status**: In Progress

## Summary

The Status area brings service health, device connectivity, and personal activity into one place. Server and Network sections stay available while signed out, while Activity requires an account session. The screen uses clear stale and unavailable states so a failed refresh never looks like a healthy zero.

## Context

The app currently has separate live and ready health routes, but no combined user facing status screen. Readiness checks the database; it does not report market worker or Solana RPC health. Device connectivity is a separate signal from app API reachability.

Trading activity can contain account specific details. It must be separated from public service status and shown through a sanitized feed rather than operational logs. The page should help users understand whether a problem is on their device, the app service, or a dependent service without exposing internal diagnostics.

## Requirements

**User stories**:
- As a user, I want to see service health and device connectivity so that I can tell where a connection problem is occurring.
- As a signed in user, I want to review recent trading and service events so that I can understand what happened.

**Acceptance criteria**:
- **AC-1**: The Status area presents Server, Network, and Activity sections in one mobile friendly screen using the existing Obsidian components and theme tokens.
- **AC-2**: Server displays user friendly states for the app API, database, market worker, and Solana RPC, with a check time for each component. It does not display raw errors or internal metrics.
- **AC-3**: Network displays connection type, internet reachability, and app API reachability separately. Unknown device reachability remains unknown and is never shown as disconnected. No IP address is displayed.
- **AC-4**: Server and Network are accessible while signed out. Activity prompts for sign in while signed out and never exposes another account's events.
- **AC-5**: Signed in Activity is time ordered and filterable by signals, executions, risk events, and service incidents. Rows show safe event type, title or asset/strategy label when available, status, and time; a row opens sanitized details.
- **AC-6**: Activity uses cursor pagination with a default page size of 25 and a maximum of 50. Refreshing or changing a filter preserves deterministic ordering and does not create duplicate rows.
- **AC-7**: On focus and pull to refresh, and every 30 seconds while foregrounded, the page refreshes. Polling pauses in the background.
- **AC-8**: If refresh fails, the last validated server/network and activity values remain in memory for the current session and are clearly marked stale with their own last checked or occurred time. A first load failure shows unavailable states, never zeros.
- **AC-9**: An authentication failure clears private Activity data and routes the user through the existing session expiry flow. Public Server and Network status remain usable.
- **AC-10**: Loading, empty, partial failure, offline, and retry states are explicit. A failure in one section does not hide healthy sections.
- **AC-11**: Activity details and responses exclude raw logs, credentials, wallet addresses, stack traces, and internal metrics.

## Options considered

### Option 1: One consolidated Status area

Show Server, Network, and Activity as focused sections in one route.

**Pros**:
- Keeps diagnostics together and adds one navigation destination.
- Makes public and private visibility boundaries clear within the same area.

**Cons**:
- The screen has several data freshness states to communicate.

### Option 2: Separate pages

Give Server, Network, and Activity separate routes.

**Pros**:
- Each page can focus on one type of diagnostic.

**Cons**:
- Adds navigation and makes a quick status check slower.

## Decision

**Chosen option**: Option 1: One consolidated Status area

Build one Status route with three sections. Keep Server and Network public, require an authenticated session for Activity, and show section level failures and timestamps.

**Implementation skills**: `expo-overview` (`expo/skills`, `.agents/skills/expo-overview/`), `expo-project-structure` (`expo/skills`, `.agents/skills/expo-project-structure/`), `expo-data-fetching` (`expo/skills`, `.agents/skills/expo-data-fetching/`)

## Rationale

Users need to identify whether an issue is device connectivity, app reachability, or a service dependency. One area supports that comparison without multiplying routes. Separating the signed in Activity section protects account data while keeping basic status useful to everyone.

## Feature design

**Data model sketch**:

No new persistent entities are introduced by this screen. Server health is an ephemeral response assembled from existing component health checks. Activity is read from the owning signal, execution, risk, and service incident records. The API merges those records for display and does not copy them into a second activity table.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/health/live` | GET | none | process liveness status | public | 503 unavailable |
| `/api/health/status` | GET | none | per component `status`, `checkedAt`, optional fixed user safe label for API, database, market worker, Solana RPC | public, rate limited to 30 requests per minute per caller address with a burst of 10 | 200 with independent component states; 429 rate limited |
| `/api/status/activity` | GET | `cursor` optional opaque string, `limit` optional integer 1 to 50 (default 25), `types` optional category list | events, per source availability and `asOf`, next cursor | authenticated | 401 expired or missing session, 400 invalid cursor/filter |

`/api/health/status` is a proposed public safe contract; it must expose no host, credential, wallet, or raw error data. Dependency names and four coarse status values are public by design. `/api/health/live` only indicates process liveness and must not be presented as database readiness. The API component uses the liveness route; the database component uses the readiness database probe. Each dependency probe has a three second deadline. A completed successful check is `operational`; a completed check that reports a limited or impaired service is `degraded`; a completed failed check is `unavailable`; a timed out, missing, or invalid check is `unknown`. `checkedAt` is the time the server completed that individual check. A previously validated state becomes stale 60 seconds after its `checkedAt`; a new unknown result does not replace a last validated state unless the response explicitly marks it stale.

Activity event fields: stable public event ID, category, safe title, safe summary, outcome/status, `occurredAt` UTC, optional safe asset or strategy display label, and category specific sanitized details. The server returns 25 events by default and at most 50 per request. It merges available sources in `occurredAt` descending order, then category ascending, source namespace ascending, and stable source event ID ascending. The opaque cursor carries those sort keys and the active filter. Changing a filter clears the cursor and starts a new query. Cursors do not expose internal database identifiers.

Activity source ownership and availability:
- Signals: the authenticated signal service records, filtered by the server derived account subject. The source contract is not implemented yet; show this filter as unavailable until it exists.
- Executions: paper trading execution/fill records, filtered by the server derived account subject. The paper trading read contract is not implemented yet; show this filter as unavailable until it exists.
- Risk events: records from the future risk event contract, filtered by the server derived account subject. Until that contract exists, show this filter as unavailable.
- Service incidents: sanitized incident records from the Operations service, scoped to incidents the service marks user visible. Until its user safe read contract exists, show this filter as unavailable. Never substitute raw logs or all internal incidents.

The Activity response returns an `events` array, a `sources` array with each category's `available`, `unavailable`, or `empty` state and source `asOf`, plus `nextCursor`. Partial source failures return HTTP 200 and preserve healthy source events; failed sources are marked unavailable. If no source is available, return HTTP 200 with an empty `events` array and unavailable states, not a resolved empty state. Feed merging deduplicates by source namespace plus source event ID.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| View Server | API health | `/api/health/status` API component; `/api/health/live` is used only as a reachability check |
| View Server | Database, market worker, Solana RPC state | Server side component checks returned by `/api/health/status` |
| View Server | Per component check time and stale label | Response `checkedAt`; client refresh attempt time determines whether retained data is stale |
| View Network | Connection type, internet reachability | `expo-network` device network state; preserve unknown when OS reports null |
| View Network | App API reachability | Request result from `/api/health/live`, independent of database readiness |
| View Activity | Event type, title, status, time, safe labels, detail | Authenticated `/api/status/activity` response from owning domain records |
| View Activity | Filters, next page | User selected categories and opaque cursor returned by Activity API |
| View Activity | Category available, empty, or unavailable state | `availableCategories` and per source status returned by Activity API; source contracts not yet implemented remain unavailable |

**Key invariants**:
- Client status never infers server component state from device connectivity or API liveness.
- A component with no reliable check is `unknown`, not `operational`.
- Activity data is scoped to the authenticated account and cleared when that session expires or changes.
- Activity ordering is stable across pages by event time descending and stable event ID tie breaker.
- Activity merges and deduplicates by source namespace and source event ID; changing filters resets pagination.
- Activity categories whose owning contracts do not yet exist are explicitly unavailable, not empty.
- Server and Network data may be public, but no raw operational diagnostics are returned.
- Retained data is memory only and always carries its source timestamp and stale marker after a failed refresh.

**Security model**:

Server and Network endpoints are public. The aggregate endpoint allows 30 requests per minute per caller address with a burst of 10. Its public body names only the API, database, market worker, and Solana RPC and exposes only coarse health states, check times, and fixed safe labels. Activity requires a valid authenticated session. Signal, execution, and risk reads use the server derived account subject; service incidents must be explicitly marked user visible by Operations. Activity responses use an allowlist of user safe fields. On 401, clear in memory activity and invoke the established session expiry route behavior. No data is persisted on device.

**Configuration required**:
- No new client secrets. Health checks use the existing server configuration and dependency clients.

**Critical test scenarios**:
- Happy path: public user loads health and network; authenticated user filters and pages the merged feed, verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**.
- Failure case: worker check exceeds its three second deadline while API and database are healthy; worker is `unknown` without a previous validated state, and the previous state is marked stale after 60 seconds, verifies **AC-2**, **AC-8**, **AC-10**.
- Auth and privacy: missing or expired session cannot read Activity, and a 401 clears retained Activity data, verifies **AC-4**, **AC-9**, **AC-11**.
- Lifecycle: polling occurs on focus and foreground interval, pauses in background, and pull to refresh recovers from offline state, verifies **AC-7**, **AC-8**, **AC-10**.

## Build plan

1. Add the public sanitized aggregate health contract and safe component check adapters, satisfying **AC-2**, **AC-10**, **AC-11**.
2. Add the Status route with device network state, API reachability, shared Obsidian UI, section timestamps, loading and failure states, satisfying **AC-1**, **AC-3**, **AC-7**, **AC-8**.
3. Add the authenticated, account scoped merged activity feed with filtering, stable cursor pagination, and sanitized detail sheet, satisfying **AC-4**, **AC-5**, **AC-6**, **AC-9**, **AC-11**.
4. Link Status from Settings and cover public/private access, partial failure, stale data, pagination, and refresh lifecycle, satisfying **AC-1**, **AC-4**, **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-10**.

## Consequences

**Positive**:
- Users can distinguish device, API, and dependency health from one screen.
- Signed out users retain access to non sensitive status information.

**Negative / tradeoffs**:
- A new public aggregate health endpoint exposes four dependency names and coarse states, and requires the stated rate limit.
- Activity requires a merged source contract across domain features that may ship at different times.
- Device internet reachability may be unknown on some platforms or states.

**Neutral**:
- Status activity reuses owning records and does not introduce a new persistence model.
- Detailed internal diagnostics remain in the Operations feature.

## Follow-up

- [ ] Define and build worker and Solana RPC health probes in the Operations feature before enabling those component states.
- [ ] Define and build event adapters as owning signal, execution, risk, and incident contracts become available. Keep unavailable categories explicit until then.

## References

**Project sources** (verifiable, in this repo):
- `AGENTS.md` (Expo Router and SDK documentation requirements)
- `src/app/api/health/live+api.ts` (process liveness)
- `src/app/api/health/ready+api.ts` (database readiness)
- `docs/scope/operations.md` (internal observability and recovery scope)
- `docs/specs/0010-authentication-screens/index.md` (session expiry behavior)

**Links** (web verified only, `sources+links` level only):
- Expo Network SDK 58 documentation: https://docs.expo.dev/versions/v58.0.0/sdk/network/
