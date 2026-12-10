# 0015. Token discovery signals

**Date**: 2026-12-10
**Status**: In Progress

## Summary

Token detail shows a plain-language breakdown of what is known about a token's stored creation record: metadata, name, symbol, discovery age, and creator presence. Data the worker does not capture yet (liquidity, holders, authorities, creator history) is shown as unknown. There is no aggregate score and no approval verdict.

## Context

Feature #9 asks for token detail and scoring with a weighted score breakdown and hard rejection rules. The market discovery worker currently stores only the Pump.fun creation record (`src/server/database/schema.ts`): mint, name, symbol, creator, metadata URI, creation seconds, and first-seen time/slot. No pricing, liquidity, holder, or authority data exists, so any weighted "safety" or "quality" score built today would be invented from name-length-style trivia and would mislead.

This spec therefore ships the honest subset first: an explainable signal list over fields that actually exist, plus explicit unknowns for everything else. A numeric score and hard rejection rules become possible only after the worker captures the underlying data (bonding-curve reserves, holder counts, mint/freeze authority state).

## Requirements

- **AC-1**: Token detail shows, for each stored field, whether it is present, a caution, missing, or unknown, with a one-line explanation a non-expert can understand.
- **AC-2**: Fields not captured by the worker (creator history, liquidity, holders, authorities) are labeled unknown with a "not captured yet" explanation — never estimated or defaulted to a positive/negative value.
- **AC-3**: A fresh discovery (under 5 minutes) is surfaced as a caution, since there has been little time to evaluate it; malformed/unreadable timestamps are unknown.
- **AC-4**: No aggregate score, grade, or "approved" verdict is shown, and the summary text states the list is not a safety score.
- **AC-5**: The evaluation is pure and deterministic: the same stored record and clock produce the same signals (covered by unit tests).

## Decision

Signals are computed client-side from the validated `MarketToken` contract (`src/features/market/scoring.ts`) and rendered on token detail. `hardRejections` is currently always empty: the only hard rules evaluable from stored fields (non-empty name/symbol, valid mint) are already enforced by the API schema before a token can reach the screen.

## Follow-up

- [ ] Capture holder counts and mint/freeze authority state in the worker, then design a weighted score and hard rejection rules on real data. (Bonding-curve spot pricing shipped separately in spec 0016; liquidity/holder/authority signals remain unknown until captured.)
- [x] Show creator history once other tokens by the same creator are queryable by creator. Done in spec 0016 (`?creator=` query + exact count); the signal turns `present` when a count is supplied.
