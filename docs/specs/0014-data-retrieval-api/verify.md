# Verify: Data retrieval API · spec 0014 · updated 2026-12-10

_Steps derived from spec 0014 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [x] Fill the persisted cache, throttle the network, then cold start the app → cached cards and a synced time appear before the first response → AC-1
- [x] Scroll down, then pull to refresh → only page zero is requested, new mints merge in, and the scroll position stays → AC-2
- [x] Scroll through nine pages → eight pages remain and the tail cursor is unchanged → AC-3
- [ ] Type a search quickly and switch the hour and day windows → one filter pass happens after 200 ms and only loaded tokens inside the window show → AC-4
- [x] Block the network → the last good feed stays visible, is labelled offline, and offers retry → AC-5
- [x] Return a 503 with MARKET_UNAVAILABLE → the feed stays visible and is labelled stale, not offline, and offers retry → AC-5
- [ ] Serve a corrupted cursor and an empty page with a cursor → both return INVALID_CURSOR, and the client refetches page zero while keeping loaded items → AC-6
- [x] Open a token card → the detail screen shows validated name, symbol, mint, creator, discovery time and slot → AC-7
- [x] Serve a detail response with a wrong field type → no value renders and the request fails with INVALID_RESPONSE → AC-7
- [ ] Vary the device locale and time zone → the last synced time formats on device, and a bad buster, malformed JSON, or expired cache leaves an empty feed without a crash → AC-9
- [x] Inspect a feed card → mint, name, symbol, firstSeenAt and firstSeenSlot come from `/api/tokens` through MarketTokenSchema → Value sourcing, render a feed card
- [x] Inspect the paging request → the cursor is the base64url value of the last loaded page firstSeenAt and mint → Value sourcing, build the next page
- [x] Let a cached feed age past 60 seconds → the stale label comes from dataUpdatedAt or a failed fetch → Value sourcing, label the feed stale
- [ ] Return each error code in turn → only NETWORK_ERROR and REQUEST_TIMEOUT produce the offline label → Value sourcing, label the feed offline
- [ ] Bump the generation during an in-flight refresh → the older result cannot repaint the feed → Value sourcing, filter generation
- [x] Load a ninth page → the oldest page drops from the front and the cursor still points at the last loaded token → Value sourcing, cap loaded pages
- [ ] Return an error body with no code → the client reports UNKNOWN with status 0 → Value sourcing, report an error

## Commands

- [x] `npm run test:logic` → 50 tests pass, covering timeout, envelope parsing, retry bounds, offline mapping, buster and age discard, page dedupe and front drop, and generation gating → AC-1 through AC-9
- [x] `npx tsc --noEmit` → clean typecheck → AC-1 through AC-9
- [x] `npx expo lint` → clean lint → AC-1 through AC-9

## Acceptance-criteria coverage

- AC-1 covered by cold start with cache and the synced time check · AC-2 covered by refresh while scrolled · AC-3 covered by nine page scroll, cursor and dedupe checks · AC-4 covered by search debounce, time window and generation steps · AC-5 covered by network, malformed, 503 and offline steps · AC-6 covered by invalid and empty cursor steps · AC-7 covered by detail render and wrong field type steps · AC-8 covered by the error code and alias tests · AC-9 covered by the persisted cache discard steps
