import { describe, expect, it } from 'vitest';

import {
  HOME_DESTINATION,
  isAllowedDestination,
  resolveGuardAction,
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

describe('resolveGuardAction', () => {
  it('protects /sessions only when signed out', () => {
    expect(resolveGuardAction('signed-out', ['sessions'])).toBe('protect-sessions');
    expect(resolveGuardAction('signed-in', ['sessions'])).toBe('none');
    expect(resolveGuardAction('hydrating', ['sessions'])).toBe('none');
  });

  it('restores the pending destination from auth entry screens when signed in', () => {
    expect(resolveGuardAction('signed-in', ['(auth)', 'sign-in'])).toBe('restore-pending');
    expect(resolveGuardAction('signed-in', ['(auth)', 'create-account'])).toBe('restore-pending');
    expect(resolveGuardAction('signed-in', ['(auth)', 'verify-email'])).toBe('restore-pending');
    expect(resolveGuardAction('signed-in', ['(auth)'])).toBe('restore-pending');
  });

  it('keeps reset password reachable while signed in', () => {
    expect(resolveGuardAction('signed-in', ['(auth)', 'reset-password'])).toBe('none');
  });

  it('leaves public shells and signed out auth screens alone', () => {
    expect(resolveGuardAction('signed-out', ['(tabs)', 'discover'])).toBe('none');
    expect(resolveGuardAction('signed-out', ['(tabs)', 'settings'])).toBe('none');
    expect(resolveGuardAction('signed-out', ['(auth)', 'sign-in'])).toBe('none');
    expect(resolveGuardAction('signed-in', ['(tabs)', 'index'])).toBe('none');
    expect(resolveGuardAction('signed-out', [])).toBe('none');
    expect(resolveGuardAction('hydrating', ['(auth)', 'sign-in'])).toBe('none');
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
