import { describe, expect, it } from 'vitest';

import { buildLicenseCatalog } from '../../scripts/license-catalog.mjs';

describe('production license catalog', () => {
  it('includes the production dependency closure and excludes dev only packages', () => {
    const lockfile = {
      packages: {
        '': {
          dependencies: { alpha: '^1', shared: '^1' },
          optionalDependencies: { optional: '^1' },
          devDependencies: { tooling: '^1' },
        },
        'node_modules/alpha': {
          version: '1.0.0',
          dependencies: { shared: '^2' },
          optionalDependencies: { transitiveOptional: '^1' },
          peerDependencies: { peer: '^1' },
        },
        'node_modules/alpha/node_modules/shared': { version: '2.0.0' },
        'node_modules/shared': { version: '1.0.0' },
        'node_modules/optional': { version: '1.0.0' },
        'node_modules/transitiveOptional': { version: '1.0.0' },
        'node_modules/peer': { version: '1.0.0' },
        'node_modules/tooling': { version: '1.0.0', dev: true },
      },
    };
    const metadata = {
      'node_modules/alpha': {
        name: 'Alpha',
        version: '1.0.0',
        license: 'Apache-2.0',
      },
      'node_modules/alpha/node_modules/shared': {
        name: 'shared',
        version: '2.0.0',
        license: 'MIT',
      },
      'node_modules/shared': {
        name: 'shared',
        version: '1.0.0',
        license: 'MIT',
      },
      'node_modules/optional': {
        name: 'optional',
        version: '1.0.0',
      },
      'node_modules/transitiveOptional': {
        name: 'transitiveOptional',
        version: '1.0.0',
        license: 'ISC',
      },
      'node_modules/peer': {
        name: 'peer',
        version: '1.0.0',
        license: 'MIT',
      },
    };

    const { entries, warnings } = buildLicenseCatalog({
      lockfile,
      readPackageJson: (path) => metadata[path] ?? null,
    });

    expect(entries.map(({ name, version }) => `${name}@${version}`)).toEqual([
      'Alpha@1.0.0',
      'optional@1.0.0',
      'peer@1.0.0',
      'shared@1.0.0',
      'shared@2.0.0',
      'transitiveOptional@1.0.0',
    ]);
    expect(entries.find((entry) => entry.name === 'optional')).toMatchObject({
      license: null,
      licenseUrl: null,
    });
    expect(warnings).toContain('optional@1.0.0 has no license metadata.');
    expect(entries.some((entry) => entry.name === 'tooling')).toBe(false);
  });

  it('rejects a lockfile without a package map or root package entry', () => {
    expect(() => buildLicenseCatalog({ lockfile: {} })).toThrow(
      'Lockfile is missing a packages map'
    );
    expect(() => buildLicenseCatalog({ lockfile: { packages: {} } })).toThrow(
      'Lockfile is missing the root package entry'
    );
  });

  it('links recognized SPDX identifiers and preserves only safe explicit URLs', () => {
    const lockfile = {
      packages: {
        '': {
          dependencies: {
            deprecated: '*',
            expression: '*',
            explicit: '*',
            fallback: '*',
            mit: '*',
            unsafe: '*',
          },
        },
        'node_modules/deprecated': { version: '1.0.0' },
        'node_modules/expression': { version: '1.0.0' },
        'node_modules/explicit': { version: '1.0.0' },
        'node_modules/fallback': {
          version: '1.0.0',
          license: { type: 'Custom', url: 'https://example.com/from-lock' },
        },
        'node_modules/mit': { version: '1.0.0' },
        'node_modules/unsafe': { version: '1.0.0' },
      },
    };
    const metadata = {
      'node_modules/deprecated': { license: 'GPL-2.0' },
      'node_modules/expression': { license: 'MIT OR Apache-2.0' },
      'node_modules/explicit': {
        license: { type: 'Custom', url: 'https://example.com/license' },
      },
      'node_modules/fallback': { name: 'fallback' },
      'node_modules/mit': { license: 'MIT' },
      'node_modules/unsafe': {
        license: { type: 'Custom', url: 'javascript:alert(1)' },
      },
    };

    const { entries } = buildLicenseCatalog({
      lockfile,
      readPackageJson: (path) => metadata[path] ?? null,
    });
    const byName = new Map(entries.map((entry) => [entry.name, entry]));

    expect(byName.get('mit')?.licenseUrl).toBe('https://spdx.org/licenses/MIT.html');
    expect(byName.get('deprecated')?.licenseUrl).toBe(
      'https://spdx.org/licenses/GPL-2.0.html'
    );
    expect(byName.get('expression')?.licenseUrl).toBeNull();
    expect(byName.get('explicit')?.licenseUrl).toBe('https://example.com/license');
    expect(byName.get('fallback')).toMatchObject({
      version: '1.0.0',
      license: 'Custom',
      licenseUrl: 'https://example.com/from-lock',
    });
    expect(byName.get('unsafe')?.licenseUrl).toBeNull();
  });
});
