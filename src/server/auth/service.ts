import { and, desc, eq, isNull, ne } from 'drizzle-orm';

import type { MarketDatabase } from '../database/client';
import {
  authSessions,
  emailVerificationChallenges,
  passwordResets,
  users,
} from '../database/schema';
import type {
  AuthSessionResponse,
  AuthUser,
  SessionSummary,
  VerificationChallenge,
} from '../../features/auth/contracts';
import type { AuthMailer } from './mailer';
import { hashPassword, verifyPassword } from './password';
import {
  generateOpaqueToken,
  generateVerificationCode,
  hashToken,
  maskEmail,
  normalizeEmail,
  tokenMatchesHash,
} from './tokens';

/**
 * Authentication and sessions service (spec 0017, feature #5).
 * Pure persistence/business logic: routes own HTTP shapes and status
 * codes, this module owns account/session state transitions. Only
 * token hashes are ever stored; raw values exist only in responses.
 */
export const ACCESS_TOKEN_TTL_MS = 15 * 60_000;
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60_000;
export const VERIFICATION_CODE_TTL_MS = 10 * 60_000;
export const VERIFICATION_MAX_ATTEMPTS = 5;
export const VERIFICATION_RESEND_COOLDOWN_MS = 60_000;
export const RESET_TOKEN_TTL_MS = 30 * 60_000;
const LAST_ACTIVE_UPDATE_MIN_INTERVAL_MS = 60_000;

export interface DeviceInput {
  name: string;
  platform: string;
}

type UserRow = typeof users.$inferSelect;
type SessionRow = typeof authSessions.$inferSelect;
type ChallengeRow = typeof emailVerificationChallenges.$inferSelect;

function sanitizeDevice(device: DeviceInput): DeviceInput {
  return {
    name: String(device.name ?? '').slice(0, 120),
    platform: String(device.platform ?? '').slice(0, 40),
  };
}

function toUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
  };
}

function toSummary(row: SessionRow, currentSessionId: string): SessionSummary {
  return {
    id: row.id,
    deviceName: row.deviceName,
    platform: row.platform,
    current: row.id === currentSessionId,
    createdAt: row.createdAt.toISOString(),
    lastActiveAt: row.lastActiveAt.toISOString(),
  };
}

function toChallenge(row: ChallengeRow, maskedEmail: string): VerificationChallenge {
  return {
    challengeId: row.id,
    maskedEmail,
    codeLength: 6,
    expiresAt: row.expiresAt.toISOString(),
    resendAvailableAt: new Date(
      row.createdAt.getTime() + VERIFICATION_RESEND_COOLDOWN_MS,
    ).toISOString(),
  };
}

async function issueSession(
  db: MarketDatabase,
  user: UserRow,
  device: DeviceInput,
): Promise<AuthSessionResponse> {
  const now = new Date();
  const accessToken = generateOpaqueToken();
  const refreshToken = generateOpaqueToken();
  const accessExpiresAt = new Date(now.getTime() + ACCESS_TOKEN_TTL_MS);
  const refreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
  const cleanDevice = sanitizeDevice(device);

  const [row] = await db
    .insert(authSessions)
    .values({
      userId: user.id,
      accessTokenHash: hashToken(accessToken),
      accessExpiresAt,
      refreshTokenHash: hashToken(refreshToken),
      refreshExpiresAt,
      deviceName: cleanDevice.name,
      platform: cleanDevice.platform,
    })
    .returning();

  return {
    accessToken,
    accessExpiresAt: accessExpiresAt.toISOString(),
    refreshToken,
    refreshExpiresAt: refreshExpiresAt.toISOString(),
    session: toSummary(row, row.id),
    user: toUser(user),
  };
}

async function trySend(mailer: AuthMailer, message: Parameters<AuthMailer['send']>[0]): Promise<boolean> {
  try {
    await mailer.send(message);
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a fresh verification challenge for the user (superseding any
 * unconsumed challenges) and emails the code. Returns null when the
 * email could not be sent.
 */
async function createAndSendChallenge(
  db: MarketDatabase,
  mailer: AuthMailer,
  user: UserRow,
): Promise<VerificationChallenge | null> {
  const now = new Date();
  await db
    .update(emailVerificationChallenges)
    .set({ consumedAt: now })
    .where(
      and(
        eq(emailVerificationChallenges.userId, user.id),
        isNull(emailVerificationChallenges.consumedAt),
      ),
    );

  const code = generateVerificationCode();
  const expiresAt = new Date(now.getTime() + VERIFICATION_CODE_TTL_MS);
  const [row] = await db
    .insert(emailVerificationChallenges)
    .values({ userId: user.id, codeHash: hashToken(code), expiresAt })
    .returning();

  const sent = await trySend(mailer, {
    to: user.email,
    subject: 'Verify your Pump Pilot email',
    text: `Your Pump Pilot verification code is ${code}. It expires in 10 minutes. If you did not create this account, you can ignore this email.`,
  });
  return sent ? toChallenge(row, maskEmail(user.email)) : null;
}

export type RegisterResult =
  | { kind: 'challenge'; challenge: VerificationChallenge }
  | { kind: 'accepted-existing' }
  | { kind: 'email-unavailable' };

export async function registerAccount(
  db: MarketDatabase,
  mailer: AuthMailer,
  emailRaw: string,
  password: string,
): Promise<RegisterResult> {
  const email = normalizeEmail(emailRaw);
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing) {
    if (existing.emailVerifiedAt) {
      // Generic response; the account owner alone gets an email.
      await trySend(mailer, {
        to: existing.email,
        subject: 'Pump Pilot account sign-in',
        text: 'Someone tried to create a Pump Pilot account with this email address. If that was you, sign in instead. If it was not you, you can ignore this email.',
      });
      return { kind: 'accepted-existing' };
    }
    // Unverified existing account: a fresh challenge acts as resend.
    // The requester still cannot verify without the emailed code, and
    // the stored password is never overwritten here.
    const challenge = await createAndSendChallenge(db, mailer, existing);
    return challenge
      ? { kind: 'challenge', challenge }
      : { kind: 'email-unavailable' };
  }

  const [user] = await db
    .insert(users)
    .values({ email, passwordHash: await hashPassword(password) })
    .returning();

  const challenge = await createAndSendChallenge(db, mailer, user);
  return challenge
    ? { kind: 'challenge', challenge }
    : { kind: 'email-unavailable' };
}

export type VerifyEmailResult =
  | { kind: 'session'; tokens: AuthSessionResponse }
  | { kind: 'invalid' };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function verifyEmail(
  db: MarketDatabase,
  challengeId: string,
  code: string,
  device: DeviceInput,
): Promise<VerifyEmailResult> {
  if (!UUID_PATTERN.test(challengeId)) return { kind: 'invalid' };
  const [challenge] = await db
    .select()
    .from(emailVerificationChallenges)
    .where(eq(emailVerificationChallenges.id, challengeId))
    .limit(1);

  const now = new Date();
  if (
    !challenge ||
    challenge.consumedAt !== null ||
    challenge.expiresAt.getTime() <= now.getTime() ||
    challenge.attempts >= VERIFICATION_MAX_ATTEMPTS
  ) {
    return { kind: 'invalid' };
  }

  if (!/^\d{6}$/.test(code) || !tokenMatchesHash(code, challenge.codeHash)) {
    const attempts = challenge.attempts + 1;
    await db
      .update(emailVerificationChallenges)
      .set({
        attempts,
        consumedAt: attempts >= VERIFICATION_MAX_ATTEMPTS ? now : null,
      })
      .where(eq(emailVerificationChallenges.id, challenge.id));
    return { kind: 'invalid' };
  }

  const [consumed] = await db
    .update(emailVerificationChallenges)
    .set({ consumedAt: now })
    .where(
      and(
        eq(emailVerificationChallenges.id, challenge.id),
        isNull(emailVerificationChallenges.consumedAt),
      ),
    )
    .returning();
  if (!consumed) return { kind: 'invalid' };

  const [user] = await db
    .update(users)
    .set({ emailVerifiedAt: now, updatedAt: now })
    .where(eq(users.id, challenge.userId))
    .returning();
  if (!user) return { kind: 'invalid' };

  return { kind: 'session', tokens: await issueSession(db, user, device) };
}

export type ResendVerificationResult =
  | { kind: 'challenge'; challenge: VerificationChallenge }
  | { kind: 'invalid' }
  | { kind: 'email-unavailable' };

export async function resendVerification(
  db: MarketDatabase,
  mailer: AuthMailer,
  challengeId: string,
): Promise<ResendVerificationResult> {
  if (!UUID_PATTERN.test(challengeId)) return { kind: 'invalid' };
  const [challenge] = await db
    .select()
    .from(emailVerificationChallenges)
    .where(eq(emailVerificationChallenges.id, challengeId))
    .limit(1);
  if (!challenge || challenge.consumedAt !== null) return { kind: 'invalid' };

  const now = new Date();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, challenge.userId))
    .limit(1);
  if (!user || user.emailVerifiedAt) return { kind: 'invalid' };

  // Respect the resend cooldown: return the existing challenge until then.
  if (now.getTime() < challenge.createdAt.getTime() + VERIFICATION_RESEND_COOLDOWN_MS) {
    return { kind: 'challenge', challenge: toChallenge(challenge, maskEmail(user.email)) };
  }

  const fresh = await createAndSendChallenge(db, mailer, user);
  return fresh
    ? { kind: 'challenge', challenge: fresh }
    : { kind: 'email-unavailable' };
}

let dummyPasswordHash: Promise<string> | undefined;

/** Keeps unknown-email sign-ins timing-similar to wrong-password ones. */
async function verifyAgainstDummy(password: string): Promise<boolean> {
  dummyPasswordHash ??= hashPassword(generateOpaqueToken());
  return verifyPassword(password, await dummyPasswordHash);
}

export type SignInResult =
  | { kind: 'session'; tokens: AuthSessionResponse }
  | { kind: 'verification-required'; challenge: VerificationChallenge }
  | { kind: 'invalid-credentials' }
  | { kind: 'email-unavailable' };

export async function signIn(
  db: MarketDatabase,
  mailer: AuthMailer,
  emailRaw: string,
  password: string,
  device: DeviceInput,
): Promise<SignInResult> {
  const email = normalizeEmail(emailRaw);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  const passwordOk = user
    ? await verifyPassword(password, user.passwordHash)
    : await verifyAgainstDummy(password);
  if (!user || !passwordOk) return { kind: 'invalid-credentials' };

  if (!user.emailVerifiedAt) {
    const challenge = await createAndSendChallenge(db, mailer, user);
    return challenge
      ? { kind: 'verification-required', challenge }
      : { kind: 'email-unavailable' };
  }

  return { kind: 'session', tokens: await issueSession(db, user, device) };
}

export type RefreshResult =
  | { kind: 'session'; tokens: AuthSessionResponse }
  | { kind: 'invalid' };

export async function refreshSession(
  db: MarketDatabase,
  refreshToken: string,
  device: DeviceInput,
): Promise<RefreshResult> {
  const presentedHash = hashToken(refreshToken);
  const now = new Date();

  const [byCurrent] = await db
    .select()
    .from(authSessions)
    .where(eq(authSessions.refreshTokenHash, presentedHash))
    .limit(1);

  if (byCurrent) {
    if (byCurrent.revokedAt !== null || byCurrent.refreshExpiresAt.getTime() <= now.getTime()) {
      return { kind: 'invalid' };
    }
    const accessToken = generateOpaqueToken();
    const newRefreshToken = generateOpaqueToken();
    const accessExpiresAt = new Date(now.getTime() + ACCESS_TOKEN_TTL_MS);
    const refreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
    const cleanDevice = sanitizeDevice(device);
    const [rotated] = await db
      .update(authSessions)
      .set({
        accessTokenHash: hashToken(accessToken),
        accessExpiresAt,
        previousRefreshTokenHash: byCurrent.refreshTokenHash,
        refreshTokenHash: hashToken(newRefreshToken),
        refreshExpiresAt,
        lastActiveAt: now,
        ...(cleanDevice.name ? { deviceName: cleanDevice.name } : {}),
        ...(cleanDevice.platform ? { platform: cleanDevice.platform } : {}),
      })
      .where(
        and(
          eq(authSessions.id, byCurrent.id),
          eq(authSessions.refreshTokenHash, presentedHash),
        ),
      )
      .returning();
    if (!rotated) return { kind: 'invalid' };

    const [user] = await db.select().from(users).where(eq(users.id, rotated.userId)).limit(1);
    if (!user) return { kind: 'invalid' };
    return {
      kind: 'session',
      tokens: {
        accessToken,
        accessExpiresAt: accessExpiresAt.toISOString(),
        refreshToken: newRefreshToken,
        refreshExpiresAt: refreshExpiresAt.toISOString(),
        session: toSummary(rotated, rotated.id),
        user: toUser(user),
      },
    };
  }

  // Reuse of a rotated-out refresh token signals theft: kill the session.
  const [byPrevious] = await db
    .select()
    .from(authSessions)
    .where(eq(authSessions.previousRefreshTokenHash, presentedHash))
    .limit(1);
  if (byPrevious && byPrevious.revokedAt === null) {
    await db
      .update(authSessions)
      .set({ revokedAt: now })
      .where(eq(authSessions.id, byPrevious.id));
    console.warn(JSON.stringify({ level: 'warn', event: 'auth.refresh_reuse_detected' }));
  }
  return { kind: 'invalid' };
}

export interface AuthenticatedSession {
  userId: string;
  sessionId: string;
}

export async function authenticateAccess(
  db: MarketDatabase,
  accessToken: string,
): Promise<AuthenticatedSession | null> {
  if (!accessToken) return null;
  const [row] = await db
    .select()
    .from(authSessions)
    .where(eq(authSessions.accessTokenHash, hashToken(accessToken)))
    .limit(1);
  const now = new Date();
  if (
    !row ||
    row.revokedAt !== null ||
    row.accessExpiresAt.getTime() <= now.getTime()
  ) {
    return null;
  }

  if (now.getTime() - row.lastActiveAt.getTime() > LAST_ACTIVE_UPDATE_MIN_INTERVAL_MS) {
    await db
      .update(authSessions)
      .set({ lastActiveAt: now })
      .where(eq(authSessions.id, row.id));
  }
  return { userId: row.userId, sessionId: row.id };
}

export async function revokeSessionById(
  db: MarketDatabase,
  sessionId: string,
): Promise<void> {
  await db
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(authSessions.id, sessionId), isNull(authSessions.revokedAt)));
}

export async function listSessions(
  db: MarketDatabase,
  userId: string,
  currentSessionId: string,
): Promise<SessionSummary[]> {
  const rows = await db
    .select()
    .from(authSessions)
    .where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)))
    .orderBy(desc(authSessions.createdAt));
  return rows
    .map((row) => toSummary(row, currentSessionId))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

export async function revokeOtherSession(
  db: MarketDatabase,
  userId: string,
  sessionId: string,
  currentSessionId: string,
): Promise<boolean> {
  if (sessionId === currentSessionId || !UUID_PATTERN.test(sessionId)) return false;
  const rows = await db
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(authSessions.id, sessionId),
        eq(authSessions.userId, userId),
        isNull(authSessions.revokedAt),
      ),
    )
    .returning({ id: authSessions.id });
  return rows.length > 0;
}

export async function revokeOtherSessions(
  db: MarketDatabase,
  userId: string,
  currentSessionId: string,
): Promise<number> {
  const rows = await db
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(authSessions.userId, userId),
        ne(authSessions.id, currentSessionId),
        isNull(authSessions.revokedAt),
      ),
    )
    .returning({ id: authSessions.id });
  return rows.length;
}

/**
 * Always resolves 'accepted' — the caller-facing response must not
 * reveal whether the email belongs to an account (spec 0017 AC-6).
 * Mail failures are logged as events only, never with contents.
 */
export async function requestPasswordReset(
  db: MarketDatabase,
  mailer: AuthMailer,
  publicBaseUrl: string,
  emailRaw: string,
): Promise<'accepted'> {
  const email = normalizeEmail(emailRaw);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (user) {
    const token = generateOpaqueToken();
    const now = new Date();
    await db.insert(passwordResets).values({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
    });
    const sent = await trySend(mailer, {
      to: user.email,
      subject: 'Reset your Pump Pilot password',
      text: `Reset your Pump Pilot password using this single-use link (expires in 30 minutes): ${publicBaseUrl}/auth/reset?token=${token}\nIf you did not request this, you can ignore this email.`,
    });
    if (!sent) {
      console.warn(JSON.stringify({ level: 'warn', event: 'auth.reset_email_failed' }));
    }
  }
  return 'accepted';
}

export type ConsumeResetResult =
  | { kind: 'valid' }
  | { kind: 'invalid' }
  | { kind: 'expired' };

export async function consumePasswordReset(
  db: MarketDatabase,
  token: string,
): Promise<ConsumeResetResult> {
  const [row] = await db
    .select()
    .from(passwordResets)
    .where(eq(passwordResets.tokenHash, hashToken(token)))
    .limit(1);
  if (!row || row.consumedAt !== null) return { kind: 'invalid' };
  if (row.expiresAt.getTime() <= new Date().getTime()) return { kind: 'expired' };
  return { kind: 'valid' };
}

export type CompleteResetResult = { kind: 'ok' } | { kind: 'invalid' };

export async function completePasswordReset(
  db: MarketDatabase,
  token: string,
  newPassword: string,
): Promise<CompleteResetResult> {
  const now = new Date();
  const [row] = await db
    .select()
    .from(passwordResets)
    .where(eq(passwordResets.tokenHash, hashToken(token)))
    .limit(1);
  if (
    !row ||
    row.consumedAt !== null ||
    row.expiresAt.getTime() <= now.getTime()
  ) {
    return { kind: 'invalid' };
  }

  const [consumed] = await db
    .update(passwordResets)
    .set({ consumedAt: now })
    .where(
      and(eq(passwordResets.id, row.id), isNull(passwordResets.consumedAt)),
    )
    .returning();
  if (!consumed) return { kind: 'invalid' };

  await db
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword), updatedAt: now })
    .where(eq(users.id, row.userId));

  // A password change ends every existing sign-in.
  await db
    .update(authSessions)
    .set({ revokedAt: now })
    .where(
      and(eq(authSessions.userId, row.userId), isNull(authSessions.revokedAt)),
    );

  return { kind: 'ok' };
}
