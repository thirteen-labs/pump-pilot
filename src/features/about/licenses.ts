import type { LicenseEntry } from './licenses.generated';

export const UNAVAILABLE_LICENSE_LABEL = 'License details unavailable';

export type LicenseSummary = {
  label: string;
  count: number;
  url: string | null;
};

/**
 * Groups the generated production dependency catalog by license value so the
 * app can show license types instead of listing every package. SPDX
 * expressions stay exactly as supplied and never gain a guessed link.
 */
export function summarizeLicenseEntries(
  entries: readonly LicenseEntry[]
): readonly LicenseSummary[] {
  const byLabel = new Map<string, LicenseSummary>();

  for (const entry of entries) {
    const label = entry.license ?? UNAVAILABLE_LICENSE_LABEL;
    const summary = byLabel.get(label);

    if (summary) {
      summary.count += 1;
      if (!summary.url && entry.licenseUrl) {
        summary.url = entry.licenseUrl;
      }
    } else {
      byLabel.set(label, { label, count: 1, url: entry.licenseUrl });
    }
  }

  return [...byLabel.values()].sort(
    (a, b) =>
      b.count - a.count ||
      a.label.localeCompare(b.label, 'en', { sensitivity: 'base' })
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
