import { existsSync, writeFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { desc, eq, isNotNull } from 'drizzle-orm';

import { hashToken } from '../src/server/auth/tokens';
import { closeDatabase, getDatabase } from '../src/server/database/client';
import { authSessions, marketTokens, users } from '../src/server/database/schema';

/**
 * Local smoke setup for server paper routes (spec 0018): creates a
 * throwaway user + session (known local-only token, SHA-256 hashed in
 * the DB like real sessions) and records candidate mints for the HTTP
 * smoke. `--cleanup` deletes the user (cascades sessions, portfolio,
 * orders, ledger). Never run against a shared/production database.
 */

if (existsSync('.env')) loadEnvFile('.env');

const EMAIL = 'smoke-paper@example.invalid';
const ACCESS_TOKEN = 'smoke-paper-access-token-local-only';

async function main(): Promise<void> {
  const { db } = getDatabase();

  if (process.argv.includes('--cleanup')) {
    await db.delete(users).where(eq(users.email, EMAIL));
    console.info(JSON.stringify({ event: 'smoke-paper.cleanup', done: true }));
    await closeDatabase();
    return;
  }

  await db.delete(users).where(eq(users.email, EMAIL));
  const [user] = await db
    .insert(users)
    .values({ email: EMAIL, passwordHash: 'smoke-not-a-real-password-hash' })
    .returning({ id: users.id });

  const now = new Date();
  await db.insert(authSessions).values({
    userId: user!.id,
    accessTokenHash: hashToken(ACCESS_TOKEN),
    accessExpiresAt: new Date(now.getTime() + 2 * 60 * 60 * 1000),
    refreshTokenHash: hashToken('smoke-paper-refresh-token-local-only'),
    refreshExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    deviceName: 'smoke',
    platform: 'smoke',
    lastActiveAt: now,
  });

  const rows = await db
    .select({ mint: marketTokens.mint })
    .from(marketTokens)
    .where(isNotNull(marketTokens.bondingCurve))
    .orderBy(desc(marketTokens.firstSeenAt))
    .limit(5);

  const payload = { token: ACCESS_TOKEN, mints: rows.map((r) => r.mint) };
  writeFileSync('work/smoke-paper-session.json', JSON.stringify(payload));
  console.info(JSON.stringify({ event: 'smoke-paper.setup', userId: user!.id, mints: payload.mints }));
  await closeDatabase();
}

void main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Smoke setup failed.');
  await closeDatabase().catch(() => undefined);
  process.exitCode = 1;
});
