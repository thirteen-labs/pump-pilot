import { describe, expect, it } from 'vitest';

import { ApiError } from '../../src/services/data-api';
import {
  GENERIC_CREDENTIALS_COPY,
  authErrorMessage,
  formatRetryAfter,
  isDefinitiveSessionEnd,
  isInvalidResetTokenError,
  isRateLimitError,
  isSessionInvalidError,
  validateEmail,
  validatePasswordConfirmation,
  validatePasswordPresent,
} from '../../src/features/auth/client';

describe('authErrorMessage', () => {
  it('maps invalid credentials to the generic copy', () => {
    const error = new ApiError('Incorrect email or password.', 401, 'INVALID_CREDENTIALS');
    expect(authErrorMessage(error)).toBe(GENERIC_CREDENTIALS_COPY);
    expect(authErrorMessage(error)).toBe('Email or password is incorrect.');
  });

  it('formats rate limits from the server Retry-After value', () => {
    const error = new ApiError('Too many attempts.', 429, 'RATE_LIMITED', 42);
    expect(authErrorMessage(error)).toBe('Too many attempts. Try again in 42 seconds.');
    const minutes = new ApiError('Too many attempts.', 429, 'RATE_LIMITED', 90);
    expect(authErrorMessage(minutes)).toBe('Too many attempts. Try again in 2 minutes.');
  });

  it('maps verification and reset failures to their spec copy', () => {
    expect(authErrorMessage(new ApiError('x', 401, 'INVALID_CODE'))).toBe(
      'That code is invalid or expired. Try again or request a new code.',
    );
    expect(authErrorMessage(new ApiError('x', 400, 'INVALID_TOKEN'))).toBe(
      'This link is invalid or expired. Request a new reset link.',
    );
  });

  it('passes server validation copy through (policy text is safe)', () => {
    const error = new ApiError('Password must be at least 8 characters long.', 400, 'VALIDATION_FAILED');
    expect(authErrorMessage(error)).toBe('Password must be at least 8 characters long.');
  });

  it('maps offline failures to the network copy', () => {
    expect(authErrorMessage(new ApiError('The server could not be reached.', 0, 'NETWORK_ERROR'))).toBe(
      'We can’t reach the server. Check your connection and try again.',
    );
    expect(authErrorMessage(new ApiError('The request took too long.', 0, 'REQUEST_TIMEOUT'))).toContain(
      'reach the server',
    );
  });

  it('falls back to a safe generic message for unknown errors', () => {
    expect(authErrorMessage(new Error('boom'))).toBe('Something went wrong. Please try again.');
    expect(authErrorMessage(undefined)).toBe('Something went wrong. Please try again.');
  });
});

describe('error predicates', () => {
  it('identifies session-invalid and rate-limit errors', () => {
    expect(isSessionInvalidError(new ApiError('x', 401, 'SESSION_INVALID'))).toBe(true);
    expect(isSessionInvalidError(new ApiError('x', 401, 'INVALID_CREDENTIALS'))).toBe(false);
    expect(isSessionInvalidError(new Error('x'))).toBe(false);
    expect(isRateLimitError(new ApiError('x', 429, 'RATE_LIMITED'))).toBe(true);
    expect(isRateLimitError(new ApiError('x', 503, 'EMAIL_UNAVAILABLE'))).toBe(false);
  });

  it('identifies definitive session ends (invalid code or any 401)', () => {
    expect(isDefinitiveSessionEnd(new ApiError('x', 401, 'SESSION_INVALID'))).toBe(true);
    expect(isDefinitiveSessionEnd(new ApiError('x', 401, 'INVALID_CREDENTIALS'))).toBe(true);
    expect(isDefinitiveSessionEnd(new ApiError('x', 403, 'FORBIDDEN'))).toBe(false);
    expect(isDefinitiveSessionEnd(new ApiError('x', 0, 'NETWORK_ERROR'))).toBe(false);
    expect(isDefinitiveSessionEnd(new ApiError('x', 429, 'RATE_LIMITED', 10))).toBe(false);
    expect(isDefinitiveSessionEnd(new Error('x'))).toBe(false);
    expect(isDefinitiveSessionEnd(undefined)).toBe(false);
  });

  it('identifies only a truly dead reset link, not correctable failures', () => {
    expect(isInvalidResetTokenError(new ApiError('x', 400, 'INVALID_TOKEN'))).toBe(true);
    expect(isInvalidResetTokenError(new ApiError('x', 400, 'VALIDATION_FAILED'))).toBe(false);
    expect(isInvalidResetTokenError(new ApiError('x', 429, 'RATE_LIMITED', 30))).toBe(false);
    expect(isInvalidResetTokenError(new ApiError('x', 0, 'NETWORK_ERROR'))).toBe(false);
    expect(isInvalidResetTokenError(new Error('x'))).toBe(false);
  });
});

describe('formatRetryAfter', () => {
  it('formats seconds, one minute, and minutes', () => {
    expect(formatRetryAfter(1)).toBe('1 seconds');
    expect(formatRetryAfter(59)).toBe('59 seconds');
    expect(formatRetryAfter(60)).toBe('1 minute');
    expect(formatRetryAfter(61)).toBe('2 minutes');
    expect(formatRetryAfter(0)).toBe('1 seconds');
  });
});

describe('field validation', () => {
  it('accepts well-formed emails and rejects malformed ones', () => {
    expect(validateEmail('jane.doe@example.com')).toBeNull();
    expect(validateEmail(' jane@example.com ')).toBeNull();
    expect(validateEmail('not-an-email')).toBe('Enter a valid email address.');
    expect(validateEmail('')).toBe('Enter a valid email address.');
    expect(validateEmail('a@b')).toBe('Enter a valid email address.');
  });

  it('requires a non-empty password without imposing policy client-side', () => {
    expect(validatePasswordPresent('x')).toBeNull();
    expect(validatePasswordPresent('')).toBe('Enter your password.');
  });

  it('checks confirmation equality only', () => {
    expect(validatePasswordConfirmation('abc12345', 'abc12345')).toBeNull();
    expect(validatePasswordConfirmation('abc12345', 'abc12346')).toBe('Passwords do not match.');
  });
});
