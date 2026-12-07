import type { LicenseEntry } from './licenses.generated';

export function filterLicenseEntries(
  entries: readonly LicenseEntry[],
  query: string
): readonly LicenseEntry[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) {
    return entries;
  }

  return entries.filter((entry) =>
    `${entry.name} ${entry.license ?? ''}`.toLowerCase().includes(normalizedQuery)
  );
}

export async function openExternalUrl(
  url: string,
  openURL: (url: string) => Promise<unknown>
): Promise<boolean> {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return false;
    }

    await openURL(url);
    return true;
  } catch {
    return false;
  }
}
