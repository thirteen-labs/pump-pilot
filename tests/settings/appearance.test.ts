import { describe, expect, it, vi } from 'vitest';

import {
  APPEARANCE_MODE_KEY,
  readAppearanceMode,
  saveAppearanceMode,
} from '../../src/features/settings/appearance';

describe('appearance preference storage', () => {
  it('uses Default when no saved preference exists', async () => {
    const store = { getItem: vi.fn().mockResolvedValue(null), setItem: vi.fn() };

    await expect(readAppearanceMode(store)).resolves.toEqual({
      mode: 'default',
      failed: false,
    });
    expect(store.getItem).toHaveBeenCalledWith(APPEARANCE_MODE_KEY);
  });

  it('loads a valid saved appearance mode', async () => {
    const store = { getItem: vi.fn().mockResolvedValue('system'), setItem: vi.fn() };

    await expect(readAppearanceMode(store)).resolves.toEqual({
      mode: 'system',
      failed: false,
    });
  });

  it('falls back to Default and reports invalid or unreadable preferences', async () => {
    const invalidStore = { getItem: vi.fn().mockResolvedValue('sepia'), setItem: vi.fn() };
    const failingStore = {
      getItem: vi.fn().mockRejectedValue(new Error('storage unavailable')),
      setItem: vi.fn(),
    };

    await expect(readAppearanceMode(invalidStore)).resolves.toEqual({
      mode: 'default',
      failed: true,
    });
    await expect(readAppearanceMode(failingStore)).resolves.toEqual({
      mode: 'default',
      failed: true,
    });
  });

  it('returns false when saving fails so the current mode can remain active', async () => {
    const store = {
      getItem: vi.fn(),
      setItem: vi.fn().mockRejectedValue(new Error('storage unavailable')),
    };

    await expect(saveAppearanceMode(store, 'light')).resolves.toBe(false);
    expect(store.setItem).toHaveBeenCalledWith(APPEARANCE_MODE_KEY, 'light');
  });
});
