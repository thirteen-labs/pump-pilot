// Scratch smoke test (local dev only): exercises the auth API end to
// end against the dev server + local DB, reading one-time codes and
// reset links from the dev outbox. Creates a throwaway user and
// deletes it (cascade) at the end. Each request carries a distinct
// x-forwarded-for so the per-caller rate limiter does not throttle
// the scripted flow; limiting itself is covered by unit tests.
import { existsSync, readFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';

if (existsSync('.env')) loadEnvFile('.env');

const BASE = 'http://127.0.0.1:3000';
const OUTBOX = 'work/auth-outbox.jsonl';
const EMAIL = `smoke-${Date.now()}@example.com`;
const PASSWORD = 'smoke-password-1';
const NEW_PASSWORD = 'smoke-password-2';

let failures = 0;
function check(label, condition) {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}`);
  if (!condition) failures += 1;
}

let callerSeq = 0;
async function api(path, { method = 'GET', body, token } = {}) {
  callerSeq += 1;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': `198.51.100.${callerSeq}`,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // 204 responses have no body
  }
  return { status: res.status, json };
}

function outboxLines() {
  if (!existsSync(OUTBOX)) return [];
  return readFileSync(OUTBOX, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function lastCodeFor(email) {
  const lines = outboxLines().filter((m) => m.to === email);
  const last = lines[lines.length - 1];
  const match = /code is (\d{6})/.exec(last?.text ?? '');
  return match ? match[1] : null;
}

function lastResetTokenFor(email) {
  const lines = outboxLines().filter((m) => m.to === email);
  const last = lines[lines.length - 1];
  const match = /token=([A-Za-z0-9_-]+)/.exec(last?.text ?? '');
  return match ? match[1] : null;
}

// --- DB sanity: auth tables exist -------------------------------------
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const tables = await sql`
  SELECT tablename FROM pg_tables
  WHERE tablename IN ('users', 'auth_sessions', 'email_verification_challenges', 'password_resets')
  ORDER BY 1`;
check('auth tables exist', tables.length === 4);

// --- Register + verify --------------------------------------------------
const createdAt = Date.now();
const reg = await api('/api/auth/register', {
  method: 'POST',
  body: { email: EMAIL, password: PASSWORD },
});
check('register returns 201 challenge', reg.status === 201 && reg.json.verificationRequired === true);
const challengeId = reg.json.challenge?.challengeId;
check('challenge has id + masked email', Boolean(challengeId) && reg.json.challenge.maskedEmail.includes('@'));

const code = lastCodeFor(EMAIL);
check('verification code landed in dev outbox', Boolean(code));

const wrongCode = await api('/api/auth/verify-email', {
  method: 'POST',
  body: { challengeId, code: code === '000000' ? '111111' : '000000' },
});
check('wrong code rejected with generic 401', wrongCode.status === 401);

const verified = await api('/api/auth/verify-email', {
  method: 'POST',
  body: { challengeId, code, device: { name: 'Smoke Phone', platform: 'android' } },
});
check(
  'verify-email issues session',
  verified.status === 200 && Boolean(verified.json.accessToken) && Boolean(verified.json.refreshToken),
);
const access1 = verified.json.accessToken;
const refresh1 = verified.json.refreshToken;
const session1Id = verified.json.session.id;
check('user marked verified', Boolean(verified.json.user.emailVerifiedAt));

// --- Sign-in: wrong password generic, right password works --------------
const badSignIn = await api('/api/auth/sign-in', {
  method: 'POST',
  body: { email: EMAIL, password: 'wrong-password' },
});
check('wrong password -> generic 401', badSignIn.status === 401 && badSignIn.json.error.code === 'INVALID_CREDENTIALS');

const unknownSignIn = await api('/api/auth/sign-in', {
  method: 'POST',
  body: { email: 'nobody@example.com', password: 'wrong-password' },
});
check('unknown email -> same generic 401', unknownSignIn.status === 401 && unknownSignIn.json.error.code === 'INVALID_CREDENTIALS');

const signIn2 = await api('/api/auth/sign-in', {
  method: 'POST',
  body: { email: EMAIL, password: PASSWORD, device: { name: 'Smoke Tablet', platform: 'ios' } },
});
check('correct sign-in issues second session', signIn2.status === 200 && Boolean(signIn2.json.accessToken));
const access2 = signIn2.json.accessToken;

// --- Session list --------------------------------------------------------
const sessions = await api('/api/auth/sessions', { token: access1 });
check(
  'sessions list shows both, current flagged',
  sessions.status === 200 && sessions.json.sessions.length === 2 && sessions.json.sessions.some((s) => s.current && s.id === session1Id),
);

// --- Refresh rotation + reuse detection ----------------------------------
const refreshed = await api('/api/auth/refresh', {
  method: 'POST',
  body: { refreshToken: refresh1 },
});
check('refresh rotates tokens', refreshed.status === 200 && refreshed.json.accessToken !== access1);
const access1b = refreshed.json.accessToken;

const reuse = await api('/api/auth/refresh', {
  method: 'POST',
  body: { refreshToken: refresh1 },
});
check('rotated refresh token reuse rejected', reuse.status === 401);

const afterReuse = await api('/api/auth/sessions', { token: access1b });
check('reuse revokes the session (new access token dead)', afterReuse.status === 401);

// --- Revoke others / delete guards ---------------------------------------
const signIn3 = await api('/api/auth/sign-in', {
  method: 'POST',
  body: { email: EMAIL, password: PASSWORD },
});
const access3 = signIn3.json.accessToken;
const session3Id = signIn3.json.session.id;

const delCurrent = await api(`/api/auth/sessions/${session3Id}`, { method: 'DELETE', token: access3 });
check('deleting current session via DELETE -> 400', delCurrent.status === 400);

const delUnknown = await api('/api/auth/sessions/00000000-0000-0000-0000-000000000000', {
  method: 'DELETE',
  token: access3,
});
check('deleting unknown session -> generic 404', delUnknown.status === 404);

const revokedOthers = await api('/api/auth/sessions/revoke-others', { method: 'POST', token: access3 });
check('revoke-others returns count', revokedOthers.status === 200 && revokedOthers.json.revoked >= 0);

const sessionsAfter = await api('/api/auth/sessions', { token: access3 });
check('only current session remains', sessionsAfter.status === 200 && sessionsAfter.json.sessions.length === 1);

// --- Password reset --------------------------------------------------------
const resetReq = await api('/api/auth/password-reset/request', {
  method: 'POST',
  body: { email: EMAIL },
});
check('reset request generic 200', resetReq.status === 200 && resetReq.json.accepted === true);

const resetReqUnknown = await api('/api/auth/password-reset/request', {
  method: 'POST',
  body: { email: 'nobody@example.com' },
});
check('reset request for unknown email identical', resetReqUnknown.status === 200 && resetReqUnknown.json.accepted === true);

const resetToken = lastResetTokenFor(EMAIL);
check('reset link landed in dev outbox', Boolean(resetToken));

const consume = await api('/api/auth/password-reset/consume', {
  method: 'POST',
  body: { token: resetToken },
});
check('consume reports valid without consuming', consume.status === 200 && consume.json.status === 'valid');

const complete = await api('/api/auth/password-reset/complete', {
  method: 'POST',
  body: { token: resetToken, newPassword: NEW_PASSWORD },
});
check('complete sets new password', complete.status === 200);

const consumeAfter = await api('/api/auth/password-reset/consume', {
  method: 'POST',
  body: { token: resetToken },
});
check('token single-use after complete', consumeAfter.json.status === 'invalid');

const oldPwSignIn = await api('/api/auth/sign-in', {
  method: 'POST',
  body: { email: EMAIL, password: PASSWORD },
});
check('old password no longer works', oldPwSignIn.status === 401);

const sessionsKilled = await api('/api/auth/sessions', { token: access3 });
check('password change revoked all sessions', sessionsKilled.status === 401);

const newPwSignIn = await api('/api/auth/sign-in', {
  method: 'POST',
  body: { email: EMAIL, password: NEW_PASSWORD },
});
check('new password signs in', newPwSignIn.status === 200);
const access4 = newPwSignIn.json.accessToken;

// --- Sign out --------------------------------------------------------------
const signOut = await api('/api/auth/sign-out', { method: 'POST', token: access4 });
check('sign-out returns 204', signOut.status === 204);

const afterSignOut = await api('/api/auth/sessions', { token: access4 });
check('signed-out token rejected', afterSignOut.status === 401);

check('flow finished quickly', Date.now() - createdAt < 120_000);

// --- Cleanup ---------------------------------------------------------------
await sql`DELETE FROM users WHERE email = ${EMAIL}`;
await sql.end({ timeout: 5 });
console.log(failures === 0 ? '\nALL AUTH SMOKE CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
