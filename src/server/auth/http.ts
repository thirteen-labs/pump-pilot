import { z } from 'zod';

import { readServerConfig } from '../config';
import { getDatabase } from '../database/client';
import { createRateLimiter } from '../status/rate-limit';
import { createAuthMailer } from './mailer';
import { authenticateAccess, type AuthenticatedSession } from './service';

/**
 * Shared plumbing for the auth API routes (spec 0017): config + db +
 * mailer access, validated JSON bodies, bearer extraction, and the
 * house error shape (`{ error: { code, message } }`).
 */

export function getAuthContext() {
  const config = readServerConfig();
  const { db } = getDatabase();
  const mailer = createAuthMailer(config);
  return { config, db, mailer };
}

export function authError(status: number, code: string, message: string, headers?: HeadersInit): Response {
  return Response.json({ error: { code, message } }, { status, headers });
}

export function validationError(error: z.ZodError): Response {
  const issue = error.issues[0];
  return authError(
    400,
    'VALIDATION_FAILED',
    issue ? issue.message : 'The request could not be validated.',
  );
}

/** Parses a JSON request body against a schema; returns a 400 response on failure. */
export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, response: authError(400, 'VALIDATION_FAILED', 'A JSON body is required.') };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, response: validationError(parsed.error) };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Credential endpoints are rate limited per caller (spec 0017 AC-7):
 * burst 10, refill 10/minute — stricter than the public read routes.
 */
const authRateLimiter = createRateLimiter(10, 10);

export function callerKey(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
}

/** Returns a 429 response when the caller is over budget, else null. */
export function rateLimitResponse(request: Request): Response | null {
  const key = callerKey(request);
  const nowMs = Date.now();
  if (authRateLimiter.allow(key, nowMs)) return null;
  return authError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.', {
    'Retry-After': String(authRateLimiter.retryAfterSeconds(key, nowMs)),
  });
}

const BEARER_PATTERN = /^Bearer\s+(.+)$/i;

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = BEARER_PATTERN.exec(header.trim());
  return match ? match[1].trim() : null;
}

/** Resolves the caller from an access token; null means unauthenticated. */
export async function requireSession(
  request: Request,
): Promise<{ ok: true; session: AuthenticatedSession } | { ok: false; response: Response }> {
  const token = bearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: authError(401, 'UNAUTHENTICATED', 'Sign in is required.'),
    };
  }
  const { db } = getAuthContext();
  const session = await authenticateAccess(db, token);
  if (!session) {
    return {
      ok: false,
      response: authError(401, 'SESSION_INVALID', 'Your session is no longer valid. Sign in again.'),
    };
  }
  return { ok: true, session };
}
