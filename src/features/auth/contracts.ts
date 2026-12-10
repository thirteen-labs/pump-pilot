import { z } from 'zod';

/**
 * Client-visible auth shapes (spec 0017, consumed by the #31 screens).
 * Token material appears ONLY in session-issuing responses; session
 * summaries never carry hashes or raw tokens.
 */
export const DeviceInfoSchema = z.object({
  name: z.string().max(120),
  platform: z.string().max(40),
});
export type DeviceInfo = z.infer<typeof DeviceInfoSchema>;

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  emailVerifiedAt: z.string().datetime().nullable(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const SessionSummarySchema = z.object({
  id: z.string().uuid(),
  deviceName: z.string(),
  platform: z.string(),
  current: z.boolean(),
  createdAt: z.string().datetime(),
  lastActiveAt: z.string().datetime(),
});
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

export const AuthSessionResponseSchema = z.object({
  accessToken: z.string().min(1),
  accessExpiresAt: z.string().datetime(),
  refreshToken: z.string().min(1),
  refreshExpiresAt: z.string().datetime(),
  session: SessionSummarySchema,
  user: AuthUserSchema,
});
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;

export const VerificationChallengeSchema = z.object({
  challengeId: z.string().uuid(),
  maskedEmail: z.string(),
  codeLength: z.literal(6),
  expiresAt: z.string().datetime(),
  resendAvailableAt: z.string().datetime(),
});
export type VerificationChallenge = z.infer<typeof VerificationChallengeSchema>;
