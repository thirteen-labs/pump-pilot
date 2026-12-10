import { describe, expect, it } from 'vitest';

import {
  hashPassword,
  passwordPolicyError,
  verifyPassword,
} from '../../src/server/auth/password';

describe('passwordPolicyError', () => {
  it('rejects passwords shorter than 8 characters', () => {
    expect(passwordPolicyError('short12')).toMatch(/at least 8/);
    expect(passwordPolicyError('')).toMatch(/at least 8/);
  });

  it('rejects passwords longer than 128 characters', () => {
    expect(passwordPolicyError('x'.repeat(129))).toMatch(/at most 128/);
  });

  it('accepts passwords within the policy bounds', () => {
    expect(passwordPolicyError('12345678')).toBeNull();
    expect(passwordPolicyError('x'.repeat(128))).toBeNull();
    expect(passwordPolicyError('correct horse battery staple')).toBeNull();
  });
});

describe('hashPassword / verifyPassword', () => {
  it('stores a self-describing scrypt hash, never the password', async () => {
    const hash = await hashPassword('hunter2-hunter2');
    expect(hash.startsWith('scrypt:16384:8:1:')).toBe(true);
    expect(hash).not.toContain('hunter2');
  });

  it('verifies the correct password and rejects wrong ones', async () => {
    const hash = await hashPassword('s3cret-s3cret');
    await expect(verifyPassword('s3cret-s3cret', hash)).resolves.toBe(true);
    await expect(verifyPassword('s3cret-s3creT', hash)).resolves.toBe(false);
    await expect(verifyPassword('', hash)).resolves.toBe(false);
  });

  it('uses a fresh salt per password', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same-password'),
      hashPassword('same-password'),
    ]);
    expect(a).not.toBe(b);
    await expect(verifyPassword('same-password', a)).resolves.toBe(true);
    await expect(verifyPassword('same-password', b)).resolves.toBe(true);
  });

  it('rejects malformed stored hashes instead of throwing', async () => {
    await expect(verifyPassword('whatever1', 'not-a-hash')).resolves.toBe(false);
    await expect(verifyPassword('whatever1', '')).resolves.toBe(false);
    await expect(verifyPassword('whatever1', 'scrypt:abc:8:1:x:y')).resolves.toBe(false);
    await expect(verifyPassword('whatever1', 'bcrypt:16384:8:1:x:y')).resolves.toBe(false);
  });
});
