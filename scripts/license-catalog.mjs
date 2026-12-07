import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const spdxLicenseIds = new Set([
  ...require('spdx-license-ids'),
  ...require('spdx-license-ids/deprecated'),
]);

function resolvePackagePath(packages, parentPath, name) {
  let current = parentPath;
  while (true) {
    const candidate = current
      ? `${current}/node_modules/${name}`
      : `node_modules/${name}`;
    if (packages[candidate]) {
      return candidate;
    }
    if (!current) {
      return null;
    }
    const boundary = current.lastIndexOf('/node_modules/');
    current = boundary >= 0 ? current.slice(0, boundary) : '';
  }
}

function readMetadata(path, lockEntry, readPackageJson) {
  const installed = readPackageJson(path);
  return {
    name: installed?.name ?? null,
    version: installed?.version ?? lockEntry.version,
    license: installed?.license ?? lockEntry.license,
    licenseUrl:
      explicitLicenseUrl(installed?.license) ??
      explicitLicenseUrl(lockEntry.license),
  };
}

function packageNameFromLockPath(path) {
  const marker = '/node_modules/';
  const nestedPackageIndex = path.lastIndexOf(marker);
  if (nestedPackageIndex >= 0) {
    return path.slice(nestedPackageIndex + marker.length);
  }
  return path.startsWith('node_modules/')
    ? path.slice('node_modules/'.length)
    : path;
}

function licenseValue(license) {
  if (typeof license === 'string') {
    return license;
  }
  if (license && typeof license === 'object' && typeof license.type === 'string') {
    return license.type;
  }
  return null;
}

function explicitLicenseUrl(license) {
  if (!license || typeof license !== 'object' || typeof license.url !== 'string') {
    return null;
  }
  try {
    const url = new URL(license.url);
    return url.protocol === 'https:' || url.protocol === 'http:' ? license.url : null;
  } catch {
    return null;
  }
}

function licenseUrl(license) {
  const explicitUrl = explicitLicenseUrl(license);
  if (explicitUrl) {
    return explicitUrl;
  }

  const identifier = licenseValue(license);
  if (identifier && spdxLicenseIds.has(identifier)) {
    return `https://spdx.org/licenses/${encodeURIComponent(identifier)}.html`;
  }
  return null;
}

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareEntries(a, b) {
  const nameOrder = compareStrings(a.name.toLowerCase(), b.name.toLowerCase());
  if (nameOrder !== 0) {
    return nameOrder;
  }
  const exactNameOrder = compareStrings(a.name, b.name);
  if (exactNameOrder !== 0) {
    return exactNameOrder;
  }
  return compareStrings(a.version, b.version);
}

/**
 * Walk production dependencies from the lockfile root, including optional and
 * installed peer dependencies. Dev only packages are never traversed.
 */
export function buildLicenseCatalog({
  lockfile,
  rootDir = process.cwd(),
  readPackageJson = null,
}) {
  if (!lockfile || typeof lockfile !== 'object' || !lockfile.packages) {
    throw new Error('Lockfile is missing a packages map');
  }

  const packages = lockfile.packages;
  const root = packages[''];
  if (!root) {
    throw new Error('Lockfile is missing the root package entry');
  }
  const roots = {
    ...root.dependencies,
    ...root.optionalDependencies,
  };

  const readInstalled =
    readPackageJson ??
    ((path) => {
      try {
        return JSON.parse(readFileSync(join(rootDir, path, 'package.json'), 'utf8'));
      } catch {
        return null;
      }
    });

  const entries = new Map();
  const visited = new Set();
  const warnings = [];
  const queue = [];

  for (const name of Object.keys(roots)) {
    const path = resolvePackagePath(packages, '', name);
    if (path) {
      queue.push(path);
    }
  }

  for (let queueIndex = 0; queueIndex < queue.length; queueIndex += 1) {
    const path = queue[queueIndex];
    if (visited.has(path)) {
      continue;
    }
    visited.add(path);

    const lockEntry = packages[path];
    if (lockEntry.dev === true) {
      continue;
    }

    const metadata = readMetadata(path, lockEntry, readInstalled);
    const name = metadata.name ?? packageNameFromLockPath(path);
    const version = metadata.version ?? lockEntry.version ?? 'unknown';
    const license = licenseValue(metadata.license);
    const url = metadata.licenseUrl ?? licenseUrl(metadata.license);

    if (!license) {
      warnings.push(`${name}@${version} has no license metadata.`);
    }

    const key = `${name}@${version}`;
    if (!entries.has(key)) {
      entries.set(key, {
        name,
        version,
        license,
        licenseUrl: url,
      });
    }

    const edges = {
      ...lockEntry.dependencies,
      ...lockEntry.optionalDependencies,
    };
    for (const peer of Object.keys(lockEntry.peerDependencies ?? {})) {
      const peerPath = resolvePackagePath(packages, path, peer);
      if (peerPath) {
        edges[peer] = true;
      }
    }
    for (const dependency of Object.keys(edges)) {
      const dependencyPath = resolvePackagePath(packages, path, dependency);
      if (dependencyPath) {
        queue.push(dependencyPath);
      }
    }
  }

  return {
    entries: [...entries.values()].sort(compareEntries),
    warnings,
  };
}
