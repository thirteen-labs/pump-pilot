import { z } from 'zod';

import { ApiError, isOfflineError, requestJson, requestJsonCommand, requestNoContent } from '../../services/data-api';

import {
  AuthSessionResponseSchema,
  SessionSummarySchema,
  VerificationChallengeSchema,
  type AuthSessionResponse,
  type DeviceInfo,
  type VerificationChallenge,
} from './contracts';

/**
 * Client for the authentication service (spec 0017, screens per spec
 * 0010). Pure module: no React Native or native imports, so the error
 * mapping and validation helpers are unit-testable. All authorization
 * decisions stay server-side; this layer only translates responses
 * into the safe, generic copy the spec requires.
 */

const emailSchema = z.string().trim().email();

/** Client-side format check only — the server owns every real rule. */
export function validateEmail(email: string): string | null {
  return emailSchema.safeParse(email).success ? null : 'Enter a valid email address.';
}

export function validatePasswordPresent(password: string): string | null {
  return password.length > 0 ? null : 'Enter your password.';
}

export function validatePasswordConfirmation(password: string, confirmation: string): string | null {
  return password === confirmation ? null : 'Passwords do not match.';
}

/** Formats a server-supplied Retry-After for display (never guessed). */
export function formatRetryAfter(seconds: number): string {
  const whole = Math.max(1, Math.ceil(seconds));
  if (whole < 60) return `${whole} seconds`;
  const minutes = Math.ceil(whole / 60);
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

export const GENERIC_CREDENTIALS_COPY = 'Email or password is incorrect.';
export const NETWORK_COPY = 'We can’t reach the server. Check your connection and try again.';
export const INVALID_CODE_COPY = 'That code is invalid or expired. Try again or request a new code.';
export const INVALID_RESET_LINK_COPY = 'This link is invalid or expired. Request a new reset link.';
export const RECOVERY_CONFIRMATION_COPY = 'If this email can be used, we’ll send the next steps.';
export const EMAIL_UNAVAILABLE_COPY = 'Email is unavailable right now. Please try again later.';

/** Maps client/server errors to spec-approved, non-revealing copy. */
export function authErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'INVALID_CREDENTIALS':
        return GENERIC_CREDENTIALS_COPY;
      case 'RATE_LIMITED':
        return `Too many attempts. Try again in ${formatRetryAfter(error.retryAfterSeconds ?? 60)}.`;
      case 'INVALID_CODE':
        return INVALID_CODE_COPY;
      case 'INVALID_TOKEN':
        return INVALID_RESET_LINK_COPY;
      case 'EMAIL_UNAVAILABLE':
        return EMAIL_UNAVAILABLE_COPY;
      case 'VALIDATION_FAILED':
        // Server validation messages describe policy/format only.
        return error.message;
      case 'SESSION_INVALID':
        return 'Your session is no longer valid. Sign in again.';
      default:
        break;
    }
    if (isOfflineError(error)) return NETWORK_COPY;
  }
  return 'Something went wrong. Please try again.';
}

export function isSessionInvalidError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'SESSION_INVALID';
}

/**
 * True when the server has definitively ended the session, so local
 * state should clear instead of retrying: an explicit invalid session
 * code, or any 401 from an authenticated call.
 */
export function isDefinitiveSessionEnd(error: unknown): boolean {
  return isSessionInvalidError(error) || (error instanceof ApiError && error.status === 401);
}

export function isRateLimitError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'RATE_LIMITED';
}

/** True only when the server says the reset token itself is dead. */
export function isInvalidResetTokenError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'INVALID_TOKEN';
}

function bearerHeaders(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}` };
}

const VerificationRequiredSchema = z.object({
  verificationRequired: z.literal(true),
  challenge: VerificationChallengeSchema,
});
const AcceptedSchema = z.object({ accepted: z.literal(true) });

export type RegisterOutcome =
  | { kind: 'challenge'; challenge: VerificationChallenge }
  | { kind: 'accepted' };

export async function register(email: string, password: string): Promise<RegisterOutcome> {
  const body = await requestJsonCommand(
    '/api/auth/register',
    z.union([VerificationRequiredSchema, AcceptedSchema]),
    { method: 'POST', body: { email, password } },
  );
  return 'challenge' in body
    ? { kind: 'challenge', challenge: body.challenge }
    : { kind: 'accepted' };
}

export async function verifyEmail(
  challengeId: string,
  code: string,
  device: DeviceInfo,
): Promise<AuthSessionResponse> {
  return requestJsonCommand('/api/auth/verify-email', AuthSessionResponseSchema, {
    method: 'POST',
    body: { challengeId, code, device },
  });
}

export async function resendVerification(challengeId: string): Promise<VerificationChallenge> {
  const body = await requestJsonCommand(
    '/api/auth/resend-verification',
    z.object({ challenge: VerificationChallengeSchema }),
    { method: 'POST', body: { challengeId } },
  );
  return body.challenge;
}

export type SignInOutcome =
  | { kind: 'session'; session: AuthSessionResponse }
  | { kind: 'verification-required'; challenge: VerificationChallenge };

export async function signIn(
  email: string,
  password: string,
  device: DeviceInfo,
): Promise<SignInOutcome> {
  const body = await requestJsonCommand(
    '/api/auth/sign-in',
    z.union([VerificationRequiredSchema, AuthSessionResponseSchema]),
    { method: 'POST', body: { email, password, device } },
  );
  return 'verificationRequired' in body
    ? { kind: 'verification-required', challenge: body.challenge }
    : { kind: 'session', session: body };
}

export async function refreshSession(
  refreshToken: string,
  device: DeviceInfo,
): Promise<AuthSessionResponse> {
  return requestJsonCommand('/api/auth/refresh', AuthSessionResponseSchema, {
    method: 'POST',
    body: { refreshToken, device },
  });
}

export async function signOut(accessToken: string): Promise<void> {
  await requestNoContent('/api/auth/sign-out', {
    method: 'POST',
    headers: bearerHeaders(accessToken),
  });
}

const SessionsResponseSchema = z.object({ sessions: z.array(SessionSummarySchema) });

export async function listSessions(accessToken: string) {
  const body = await requestJson('/api/auth/sessions', SessionsResponseSchema, undefined, bearerHeaders(accessToken));
  return body.sessions;
}

export async function revokeSession(accessToken: string, sessionId: string): Promise<void> {
  await requestNoContent(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: bearerHeaders(accessToken),
  });
}

export async function revokeOtherSessions(accessToken: string): Promise<number> {
  const body = await requestJsonCommand('/api/auth/sessions/revoke-others', z.object({ revoked: z.number() }), {
    method: 'POST',
    headers: bearerHeaders(accessToken),
  });
  return body.revoked;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await requestJsonCommand('/api/auth/password-reset/request', AcceptedSchema, {
    method: 'POST',
    body: { email },
  });
}

export type ResetLinkState = 'valid' | 'invalid' | 'expired';

export async function consumePasswordReset(token: string): Promise<ResetLinkState> {
  const body = await requestJsonCommand(
    '/api/auth/password-reset/consume',
    z.object({ status: z.enum(['valid', 'invalid', 'expired']) }),
    { method: 'POST', body: { token } },
  );
  return body.status;
}

export async function completePasswordReset(token: string, newPassword: string): Promise<void> {
  await requestJsonCommand(
    '/api/auth/password-reset/complete',
    z.object({ status: z.literal('password-updated') }),
    { method: 'POST', body: { token, newPassword } },
  );
}
