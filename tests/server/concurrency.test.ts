import { describe, expect, it } from 'vitest';

import { mapWithConcurrency } from '../../src/server/concurrency';

describe('mapWithConcurrency', () => {
  it('preserves order while capping concurrent work', async () => {
    let active = 0;
    let maxActive = 0;
    const result = await mapWithConcurrency([30, 10, 20, 0], 2, async (value) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, value));
      active -= 1;
      return value * 2;
    });

    expect(result).toEqual([60, 20, 40, 0]);
    expect(maxActive).toBeLessThanOrEqual(2);
    expect(maxActive).toBeGreaterThan(1);
  });

  it('returns an empty list for empty input', async () => {
    await expect(mapWithConcurrency([], 4, async (value: string) => value)).resolves.toEqual([]);
  });
});
