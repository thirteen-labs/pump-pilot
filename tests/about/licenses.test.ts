import { describe, expect, it, vi } from 'vitest';

import { filterLicenseEntries, openExternalUrl } from '../../src/features/about/licenses';

const entries = [
  { name: '@scope/Widget', version: '2.0.0', license: 'Apache-2.0', licenseUrl: null },
  { name: 'color-tools', version: '1.2.0', license: 'MIT OR ISC', licenseUrl: null },
  { name: 'unknown-package', version: '1.0.0', license: null, licenseUrl: null },
];

describe('license catalog helpers', () => {
  it('matches partial package names and license values without case sensitivity', () => {
    expect(filterLicenseEntries(entries, '  WIDGET ')).toEqual([entries[0]]);
    expect(filterLicenseEntries(entries, 'apache')).toEqual([entries[0]]);
    expect(filterLicenseEntries(entries, 'isc')).toEqual([entries[1]]);
    expect(filterLicenseEntries(entries, 'unlisted')).toEqual([]);
    expect(filterLicenseEntries(entries, '   ')).toBe(entries);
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
