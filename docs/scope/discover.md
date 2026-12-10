# Discover Page

## Current read only scanner

The Discover screen reads pages from `GET /api/tokens` and validates each response with the shared market token schemas. It displays only values supplied by the API: name, symbol, mint, discovery time, and slot.

The current scanner supports:

- Debounced search by token name, symbol, or mint address.
- Discovery time filters for all loaded results, the last hour, or the last 24 hours.
- Newest first and oldest first ordering of loaded results.
- Pull to refresh and a visible refresh action.
- Cursor based pagination with duplicate mint protection.
- Initial loading, no data, no matching results, feed error, pagination error, and refresh failure states.

The Discover list uses FlashList as its only scroll container. Its filters and ordering use the loaded token fields; the API does not yet return price, volume, holder, score, or category data. It does not invent those values or offer a trade action.

## Deferred scanner data

Risk flags require a decided risk model and source data. Paper buy requires the paper trading and accounting features. Server backed market freshness needs an API freshness value; the current UI instead reports when it last checked the feed and retains already loaded rows after a refresh failure.
