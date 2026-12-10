import { describe, expect, it, vi } from 'vitest';

import {
  openExternalUrl,
  summarizeLicenseEntries,
} from '../../src/features/about/licenses';

const entries = [
  {
    name: 'alpha',
    version: '1.0.0',
    license: 'MIT',
    licenseUrl: 'https://spdx.org/licenses/MIT.html',
  },
  {
    name: 'beta',
    version: '1.0.0',
    license: 'MIT',
    licenseUrl: 'https://spdx.org/licenses/MIT.html',
  },
  {
    name: 'gamma',
    version: '1.0.0',
    license: 'Apache-2.0',
    licenseUrl: 'https://spdx.org/licenses/Apache-2.0.html',
  },
  {
    name: 'delta',
    version: '1.0.0',
    license: '(MIT OR Apache-2.0)',
    licenseUrl: null,
  },
  {
    name: 'epsilon',
    version: '1.0.0',
    license: null,
    licenseUrl: null,
  },
];

describe('license helpers', () => {
  it('summarizes license types by count without guessing links for expressions', () => {
    expect(summarizeLicenseEntries(entries)).toEqual([
      { label: 'MIT', count: 2, url: 'https://spdx.org/licenses/MIT.html' },
      { label: '(MIT OR Apache-2.0)', count: 1, url: null },
      {
        label: 'Apache-2.0',
        count: 1,
        url: 'https://spdx.org/licenses/Apache-2.0.html',
      },
      { label: 'License details unavailable', count: 1, url: null },
    ]);
    expect(summarizeLicenseEntries([])).toEqual([]);
  });

  it('opens only web URLs and reports open failures to the caller', async () => {
    const openURL = vi.fn().mockResolvedValue(undefined);
    const failingOpenURL = vi.fn().mockRejectedValue(new Error('no browser'));

    await expect(openExternalUrl('https://spdx.org/licenses/MIT.html', openURL)).resolves.toBe(
      true
    );
    await expect(openExternalUrl('javascript:alert(1)', openURL)).resolves.toBe(false);
    await expect(openExternalUrl('not a url', openURL)).resolves.toBe(false);
    await expect(
      openExternalUrl('https://spdx.org/licenses/MIT.html', failingOpenURL)
    ).resolves.toBe(false);
    expect(openURL).toHaveBeenCalledExactlyOnceWith('https://spdx.org/licenses/MIT.html');
  });
});
