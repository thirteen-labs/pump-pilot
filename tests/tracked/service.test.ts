import { describe, expect, it } from 'vitest';

import { normalizeAssetMint } from '../../src/server/tracked/service';

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

describe('normalizeAssetMint (trades assetMint filter)', () => {
  it('groups the wrapped SOL mint under the SOL sentinel', () => {
    expect(normalizeAssetMint(WRAPPED_SOL)).toBe('SOL');
  });

  it('leaves the SOL sentinel unchanged', () => {
    expect(normalizeAssetMint('SOL')).toBe('SOL');
  });

  it('leaves a token mint unchanged', () => {
    expect(normalizeAssetMint(USDC)).toBe(USDC);
  });
});
