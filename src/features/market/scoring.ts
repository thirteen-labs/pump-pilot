import type { MarketToken } from './contracts';

/**
 * Discovery signals for a token (feature #9, spec 0015).
 *
 * These summarize ONLY the stored creation record (name, symbol, metadata
 * URI, creator, discovery time). Liquidity, holders, authorities, and
 * creator history are not captured yet, so they are reported as unknown —
 * never estimated. There is deliberately no aggregate "approved" verdict
 * and no buy recommendation: a completeness summary of a creation record
 * must not read as a safety score.
 */
export type SignalKind = 'present' | 'caution' | 'missing' | 'unknown';

export type DiscoverySignal = {
  id: string;
  label: string;
  kind: SignalKind;
  detail: string;
};

export type TokenSignals = {
  signals: DiscoverySignal[];
  /** Hard rejection reasons evaluable from stored fields. Currently none can be evaluated beyond malformed records, which the API schema already rejects. */
  hardRejections: string[];
  summary: string;
};

const FIVE_MINUTES_MS = 5 * 60_000;
const ONE_HOUR_MS = 60 * 60_000;

export function getTokenSignals(
  token: MarketToken,
  nowMs: number,
  creatorDiscoveredCount?: number,
): TokenSignals {
  const signals: DiscoverySignal[] = [];

  signals.push(metadataSignal(token));
  signals.push(nameSignal(token));
  signals.push(symbolSignal(token));
  signals.push(ageSignal(token, nowMs));

  signals.push({
    id: 'creator',
    label: 'Creator recorded',
    kind: token.creator.trim().length > 0 ? 'present' : 'missing',
    detail:
      token.creator.trim().length > 0
        ? 'A creator address was recorded at creation.'
        : 'No creator address was recorded.',
  });
  signals.push(
    creatorDiscoveredCount === undefined
      ? {
          id: 'creator-history',
          label: 'Creator history',
          kind: 'unknown' as const,
          detail: 'Creator track record is not tracked yet.',
        }
      : {
          id: 'creator-history',
          label: 'Creator history',
          kind: 'present' as const,
          detail:
            creatorDiscoveredCount === 1
              ? 'This is the creator\u2019s only token in the discovered set so far.'
              : `${creatorDiscoveredCount} tokens by this creator in the discovered set (including this one).`,
        },
  );
  signals.push({
    id: 'liquidity-holders',
    label: 'Liquidity and holders',
    kind: 'unknown',
    detail: 'Liquidity, holder, and authority data are not captured yet.',
  });

  const present = signals.filter((s) => s.kind === 'present').length;
  const caution = signals.filter((s) => s.kind === 'caution').length;
  const missing = signals.filter((s) => s.kind === 'missing').length;
  const unknown = signals.filter((s) => s.kind === 'unknown').length;

  return {
    signals,
    hardRejections: [],
    summary:
      `${present} present, ${caution} caution, ${missing} missing, ${unknown} unknown. ` +
      'This summarizes the stored creation record only — it is not a safety score.',
  };
}

function metadataSignal(token: MarketToken): DiscoverySignal {
  const uri = token.metadataUri.trim();
  if (uri.length === 0) {
    return {
      id: 'metadata',
      label: 'Metadata',
      kind: 'missing',
      detail: 'No metadata URI was recorded for this token.',
    };
  }
  if (/^https:\/\//i.test(uri)) {
    return {
      id: 'metadata',
      label: 'Metadata',
      kind: 'present',
      detail: 'An HTTPS metadata URI was recorded at creation.',
    };
  }
  return {
    id: 'metadata',
    label: 'Metadata',
    kind: 'caution',
    detail: 'The recorded metadata URI is not HTTPS.',
  };
}

function nameSignal(token: MarketToken): DiscoverySignal {
  const name = token.name.trim();
  if (name.length === 0) {
    return {
      id: 'name',
      label: 'Name',
      kind: 'missing',
      detail: 'No token name was recorded.',
    };
  }
  if (name.length < 2) {
    return {
      id: 'name',
      label: 'Name',
      kind: 'caution',
      detail: 'The token name is a single character.',
    };
  }
  return {
    id: 'name',
    label: 'Name',
    kind: 'present',
    detail: 'A token name was recorded at creation.',
  };
}

function symbolSignal(token: MarketToken): DiscoverySignal {
  const symbol = token.symbol.trim();
  if (symbol.length === 0) {
    return {
      id: 'symbol',
      label: 'Symbol',
      kind: 'missing',
      detail: 'No token symbol was recorded.',
    };
  }
  if (/^[A-Za-z0-9]{2,10}$/.test(symbol)) {
    return {
      id: 'symbol',
      label: 'Symbol',
      kind: 'present',
      detail: 'A short alphanumeric symbol was recorded.',
    };
  }
  return {
    id: 'symbol',
    label: 'Symbol',
    kind: 'caution',
    detail: 'The symbol is unusually long or contains non-alphanumeric characters.',
  };
}

function ageSignal(token: MarketToken, nowMs: number): DiscoverySignal {
  const discoveredMs = Date.parse(token.firstSeenAt);
  if (Number.isNaN(discoveredMs)) {
    return {
      id: 'age',
      label: 'Discovery age',
      kind: 'unknown',
      detail: 'The discovery time could not be read.',
    };
  }
  const ageMs = nowMs - discoveredMs;
  if (ageMs < 0) {
    return {
      id: 'age',
      label: 'Discovery age',
      kind: 'unknown',
      detail: 'The discovery time is in the future relative to this device.',
    };
  }
  if (ageMs < FIVE_MINUTES_MS) {
    return {
      id: 'age',
      label: 'Discovery age',
      kind: 'caution',
      detail: 'Discovered less than 5 minutes ago — very little time to evaluate it.',
    };
  }
  if (ageMs < ONE_HOUR_MS) {
    return {
      id: 'age',
      label: 'Discovery age',
      kind: 'present',
      detail: 'Discovered between 5 minutes and 1 hour ago.',
    };
  }
  return {
    id: 'age',
    label: 'Discovery age',
    kind: 'present',
    detail: 'Discovered over 1 hour ago.',
  };
}

export function signalKindLabel(kind: SignalKind): string {
  switch (kind) {
    case 'present':
      return 'Present';
    case 'caution':
      return 'Caution';
    case 'missing':
      return 'Missing';
    case 'unknown':
      return 'Unknown';
  }
}
