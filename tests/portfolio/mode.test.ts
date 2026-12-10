import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PORTFOLIO_MODE,
  PORTFOLIO_MODE_COPY,
  PORTFOLIO_MODES,
} from '../../src/features/portfolio/mode';

describe('portfolio mode shell', () => {
  it('defaults to paper and keeps paper and live modes separate', () => {
    expect(PORTFOLIO_MODES).toEqual(['paper', 'live']);
    expect(DEFAULT_PORTFOLIO_MODE).toBe('paper');
    expect(PORTFOLIO_MODE_COPY.paper.statusLabel).not.toBe(
      PORTFOLIO_MODE_COPY.live.statusLabel
    );
  });

  it('keeps live locked until authentication and never signs transactions', () => {
    expect(PORTFOLIO_MODE_COPY.live.lockedDescription).toContain('authentication');
    expect(PORTFOLIO_MODE_COPY.live.lockedDescription).toContain('never signs');
  });

  it('reports paper values as unknown instead of inventing balances', () => {
    expect(PORTFOLIO_MODE_COPY.paper.positionsDescription).toContain('unknown');
    expect(PORTFOLIO_MODE_COPY.paper.positionsDescription).not.toMatch(/\d+ SOL/);
  });
});
