import { describe, expect, it } from 'vitest';

import {
  HOME_DESTINATION,
  isAllowedDestination,
  resolvePendingDestination,
} from '../../src/features/auth/navigation';

describe('resolvePendingDestination', () => {
  it('keeps allowlisted in-app destinations', () => {
    expect(resolvePendingDestination('/sessions')).toBe('/sessions');
    expect(resolvePendingDestination('/(tabs)/portfolio')).toBe('/(tabs)/portfolio');
    expect(resolvePendingDestination('/status')).toBe('/status');
  });

  it('falls back to Home for missing or foreign values', () => {
    expect(resolvePendingDestination(null)).toBe(HOME_DESTINATION);
    expect(resolvePendingDestination(undefined)).toBe(HOME_DESTINATION);
    expect(resolvePendingDestination('')).toBe(HOME_DESTINATION);
    expect(resolvePendingDestination('https://evil.example/phish')).toBe(HOME_DESTINATION);
    expect(resolvePendingDestination('/(auth)/sign-in')).toBe(HOME_DESTINATION);
    expect(resolvePendingDestination('/not-a-route')).toBe(HOME_DESTINATION);
  });
});

describe('isAllowedDestination', () => {
  it('accepts only exact allowlisted paths', () => {
    expect(isAllowedDestination('/sessions')).toBe(true);
    expect(isAllowedDestination('/sessions/extra')).toBe(false);
    expect(isAllowedDestination('/')).toBe(false);
    expect(isAllowedDestination('//sessions')).toBe(false);
    expect(isAllowedDestination(undefined)).toBe(false);
  });
});
