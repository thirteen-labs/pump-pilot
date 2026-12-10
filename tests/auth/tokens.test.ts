import { describe, expect, it } from 'vitest';

import {
  generateOpaqueToken,
  generateVerificationCode,
  hashToken,
  maskEmail,
  normalizeEmail,
  tokenMatchesHash,
} from '../../src/server/auth/tokens';

describe('token hashing', () => {
  it('is deterministic for the same token', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'));
    expect(hashToken('abc')).not.toBe(hashToken('abd'));
  });

  it('matches only the exact token', () => {
    const token = generateOpaqueToken();
    expect(tokenMatchesHash(token, hashToken(token))).toBe(true);
    expect(tokenMatchesHash(`${token}x`, hashToken(token))).toBe(false);
  });

  it('handles stored hashes of a different length without throwing', () => {
    expect(tokenMatchesHash('anything', 'short')).toBe(false);
    expect(tokenMatchesHash('anything', '')).toBe(false);
  });

  it('generates distinct opaque tokens', () => {
    expect(generateOpaqueToken()).not.toBe(generateOpaqueToken());
    expect(generateOpaqueToken().length).toBeGreaterThanOrEqual(32);
  });
});

describe('generateVerificationCode', () => {
  it('always produces exactly six digits', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateVerificationCode()).toMatch(/^\d{6}$/);
    }
  });
});

describe('maskEmail / normalizeEmail', () => {
  it('masks the local part beyond the first two characters', () => {
    expect(maskEmail('john.doe@example.com')).toBe('jo******@example.com');
    expect(maskEmail('ab@example.com')).toBe('ab*@example.com');
    expect(maskEmail('a@example.com')).toBe('a*@example.com');
  });

  it('normalizes case and surrounding whitespace', () => {
    expect(normalizeEmail('  Jane.Doe@Example.COM ')).toBe('jane.doe@example.com');
  });
});
