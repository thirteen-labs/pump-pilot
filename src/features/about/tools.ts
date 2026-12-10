export type ToolEntry = {
  name: string;
  purpose: string;
  url: string | null;
};

/** Curated, static list of the technologies used by Pump Pilot. */
export const TOOL_ENTRIES: readonly ToolEntry[] = [
  {
    name: 'Expo',
    purpose: 'Framework, build, and update tooling',
    url: 'https://expo.dev',
  },
  {
    name: 'Expo Router',
    purpose: 'File-based navigation',
    url: 'https://docs.expo.dev/router/introduction/',
  },
  {
    name: 'React Native',
    purpose: 'Cross-platform native UI',
    url: 'https://reactnative.dev',
  },
  {
    name: 'FlashList',
    purpose: 'Performant list rendering',
    url: 'https://shopify.github.io/flash-list/docs/',
  },
  {
    name: 'iconoir',
    purpose: 'Icon library',
    url: 'https://iconoir.com/',
  },
  {
    name: 'Inter',
    purpose: 'App typeface',
    url: 'https://rsms.me/inter/',
  },
  {
    name: 'Drizzle ORM',
    purpose: 'Database schema and queries',
    url: 'https://orm.drizzle.team/docs/overview',
  },
  {
    name: 'Zod',
    purpose: 'Runtime schema validation',
    url: 'https://zod.dev/',
  },
  {
    name: 'Solana RPC provider',
    purpose: 'Market data source',
    url: null,
  },
];
