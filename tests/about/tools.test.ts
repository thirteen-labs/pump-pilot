import { describe, expect, it } from 'vitest';

import { TOOL_ENTRIES } from '../../src/features/about/tools';

describe('tools used list', () => {
  it('has unique names, exact https links, and a generic provider without a link', () => {
    const names = TOOL_ENTRIES.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);

    for (const tool of TOOL_ENTRIES) {
      if (tool.url) {
        expect(tool.url).toMatch(/^https:\/\//);
      }
      expect(tool.purpose.length).toBeGreaterThan(0);
    }

    expect(TOOL_ENTRIES.find((tool) => tool.name === 'Solana RPC provider')?.url).toBeNull();
  });
});
