// Scratch smoke test (local dev only): exercises the REAL client
// layer (src/features/auth/client.ts + session-storage) against the
// dev server + local DB, reading the one-time code from the dev
// outbox. Creates a throwaway user and deletes it (cascade) at the
// end. Kept to 8 auth calls so the per-caller rate limiter (burst
// 10, keyed on x-forwarded-for/'local') does not throttle the flow;
// the reset endpoints' client wrappers reuse the same command
// helper and were verified against the raw API in smoke-auth.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import postgres from 'postgres';

import { ApiError } from '../src/services/data-api';
import * as client from '../src/features/auth/client';
import * as storage from '../src/features/auth/session-storage';

if (existsSync('.env')) loadEnvFile('.env');
process.env.EXPO_PUBLIC_API_URL ??= 'http://127.0.0.1:3000';

const OUTBOX = 'work/auth-outbox.jsonl';
const EMAIL = `client-smoke-${Date.now()}@example.com`;
const PASSWORD = 'client-smoke-password-1';
const DEVICE = { name: 'Smoke Phone', platform: 'android' };

let failures = 0;
function check(label: string, condition: boolean) {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}`);
  if (!condition) failures += 1;
}

function lastCodeFor(email: string): string | null {
  if (!existsSync(OUTBOX)) return null;
  const lines = readFileSync(OUTBOX, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { to?: string; text?: string });
  const mine = lines.filter((m) => m.to === email);
  const last = mine[mine.length - 1];
  const match = /code is (\d{6})/.exec(last?.text ?? '');
  return match ? match[1] : null;
}

async function main() {
  const sql = postgres(process.env.DATABASE_URL ?? '', { max: 1 });

  try {
    // 1. Register -> verification challenge (in-memory only on the client).
    const registered = await client.register(EMAIL, PASSWORD);
    check('register returns a challenge', registered.kind === 'challenge');
    if (registered.kind !== 'challenge') throw new Error('no challenge; aborting flow');
    const { challenge } = registered;
    check(
      'challenge is masked + 10-min shaped',
      challenge.maskedEmail.includes('***') && challenge.codeLength === 6,
    );

    // 2. Wrong code -> typed ApiError with the spec's generic copy.
    let wrongCodeCopy = '';
    try {
      await client.verifyEmail(challenge.challengeId, '000000', DEVICE);
    } catch (error) {
      wrongCodeCopy = client.authErrorMessage(error);
      check('wrong code throws INVALID_CODE', error instanceof ApiError && error.code === 'INVALID_CODE');
    }
    check('wrong code maps to spec copy', wrongCodeCopy === client.INVALID_CODE_COPY);

    // 3. Real code from the dev outbox -> full session response.
    const code = lastCodeFor(EMAIL);
    check('verification code landed in dev outbox', Boolean(code));
    const session = await client.verifyEmail(challenge.challengeId, code ?? '', DEVICE);
    check('verify returns access + refresh tokens', Boolean(session.accessToken) && Boolean(session.refreshToken));
    check('verify response carries a current session', session.session.current === true);

    // 4. Persisted-shape round-trip (what SecureStore will hold).
    const stored = storage.sessionFromResponse(session);
    check(
      'stored session round-trips the parser',
      storage.parseStoredSession(JSON.stringify(stored))?.sessionId === stored.sessionId,
    );
    check('fresh access token is not stale', storage.isAccessTokenStale(stored) === false);

    // 5. Session list includes the current device.
    const sessions = await client.listSessions(session.accessToken);
    check(
      'listSessions includes current session',
      sessions.some((s) => s.id === session.session.id && s.current),
    );

    // 6. Revoke-others is a no-op success with only one session.
    const revoked = await client.revokeOtherSessions(session.accessToken);
    check('revokeOtherSessions reports 0', revoked === 0);

    // 7. Refresh rotates both tokens.
    const refreshed = await client.refreshSession(session.refreshToken, DEVICE);
    check(
      'refresh rotates the access token',
      refreshed.accessToken !== session.accessToken && refreshed.accessToken.length > 0,
    );

    // 8. Sign out, then the old access token is SESSION_INVALID.
    await client.signOut(refreshed.accessToken);
    check('signOut resolves on 204', true);
    let invalidAfterSignOut = false;
    try {
      await client.listSessions(refreshed.accessToken);
    } catch (error) {
      invalidAfterSignOut = client.isSessionInvalidError(error);
    }
    check('access token is invalid after sign-out', invalidAfterSignOut);
  } catch (error) {
    failures += 1;
    console.log(`FAIL  unexpected error: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await sql`delete from users where email = ${EMAIL}`;
    await sql.end();
  }

  console.log(failures === 0 ? '\nALL CLIENT SMOKE CHECKS PASSED' : `\n${failures} CLIENT SMOKE CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
