// Scratch smoke test (local dev only): proves watched wallet add,
// sync, snapshot, and trades against the production server build and
// local DB. Creates a throwaway user and deletes it at the end.
import { existsSync, readFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import postgres from 'postgres';

import { deriveTrackedMetrics } from '../src/server/tracked/derive';

if (existsSync('.env')) loadEnvFile('.env');

const BASE = 'http://127.0.0.1:3000';
const OUTBOX = 'work/auth-outbox.jsonl';
const EMAIL = `tracked-smoke-${Date.now()}@example.com`;
const PASSWORD = 'smoke-password-1';

let failures = 0;
function check(label: string, condition: boolean) {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}`);
  if (!condition) failures += 1;
}

let callerSeq = 0;
async function api(path: string, options: { method?: string; body?: unknown; token?: string } = {}) {
  callerSeq += 1;
  const res = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': `198.51.101.${callerSeq}`,
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // 204 responses have no body
  }
  return { status: res.status, json };
}

function lastCodeFor(email: string): string | null {
  if (!existsSync(OUTBOX)) return null;
  const lines = readFileSync(OUTBOX, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((m) => m.to === email);
  const last = lines[lines.length - 1];
  const match = /code is (\d{6})/.exec(last?.text ?? '');
  return match ? match[1] : null;
}

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  // Wallet with real but small history: a recent token creator whose
  // finalized signature count is modest, so the free RPC tier can
  // settle the sync without hammering it.
  const creatorRows = await sql`
    SELECT DISTINCT creator FROM market_tokens ORDER BY creator LIMIT 30`;
  let walletAddress = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  for (const row of creatorRows) {
    const candidate = row.creator as string;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const res = await fetch(process.env.SOLANA_RPC_HTTP_URL!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [candidate, { limit: 100, commitment: 'finalized' }] }),
      });
      if (res.status === 200) {
        const json: any = await res.json();
        const count = Array.isArray(json.result) ? json.result.length : 0;
        if (count >= 1 && count < 100) {
          walletAddress = candidate;
          console.log(`Picked creator wallet with ${count} signatures`);
          break;
        }
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
    if (walletAddress === row.creator) break;
  }
  console.log(`Using creator wallet ${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}`);

  const reg = await api('/api/auth/register', { method: 'POST', body: { email: EMAIL, password: PASSWORD } });
  check('register returns 201 challenge', reg.status === 201);
  const code = lastCodeFor(EMAIL);
  check('verification code in dev outbox', Boolean(code));
  const verified = await api('/api/auth/verify-email', {
    method: 'POST',
    body: { challengeId: reg.json.challenge?.challengeId, code, device: { name: 'Smoke Phone', platform: 'android' } },
  });
  check('verify-email issues session', verified.status === 200 && Boolean(verified.json.accessToken));
  const token: string = verified.json.accessToken;

  const unauthenticated = await api('/api/tracked-wallets');
  check('signed out list returns 401', unauthenticated.status === 401);

  const invalid = await api('/api/tracked-wallets', { method: 'POST', token, body: { walletAddress: '0'.repeat(44) } });
  check('invalid address returns 400', invalid.status === 400 && invalid.json?.error?.code === 'INVALID_WALLET_ADDRESS');

  const added = await api('/api/tracked-wallets', {
    method: 'POST',
    token,
    body: { walletAddress: `  ${walletAddress}  `, label: '  Smoke Wallet  ' },
  });
  check('add returns 201 with trimmed label', added.status === 201 && added.json?.label === 'Smoke Wallet');
  check('initial snapshot is honest zero state', Boolean(added.json?.metrics)
    && added.json.metrics.closedTradeCount === 0
    && added.json.metrics.realizedKnownLamports === null
    && added.json.metrics.basisStatus === 'unknown'
    && added.json.metrics.eligible === false);
  const entryId: string = added.json?.id ?? '';

  const duplicate = await api('/api/tracked-wallets', {
    method: 'POST',
    token,
    body: { walletAddress, label: 'Should Not Stick' },
  });
  check('duplicate add returns 200 same entry, label unchanged', duplicate.status === 200
    && duplicate.json?.id === entryId && duplicate.json?.label === 'Smoke Wallet');

  // Wait for the durable sync job to settle.
  let entry = added.json;
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    const detail = await api(`/api/tracked-wallets/${entryId}`, { token });
    entry = detail.json;
    if (['ready', 'incomplete', 'failed'].includes(entry?.syncState ?? '')) break;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  console.log(`Sync settled as ${entry?.syncState} with ${entry?.metrics?.totalTradeCount} total trades`);
  check('sync settles ready or incomplete with trades saved', (entry?.syncState === 'ready' || entry?.syncState === 'incomplete')
    && entry?.metrics?.totalTradeCount > 0);

  const list = await api('/api/tracked-wallets?limit=25', { token });
  check('list contains the entry', list.status === 200 && list.json.entries?.some((e: any) => e.id === entryId));

  // Recompute metrics from saved DB trades and compare with the snapshot.
  const tradeRows = await sql`
    SELECT signature, entry_index, activity_type, normalized_mint, token_decimals,
           quantity_delta_atomic, value_sol_lamports, swap_fee_lamports, occurred_at
    FROM tracked_wallet_trades WHERE tracked_wallet_id = ${entryId}
    ORDER BY occurred_at ASC, signature ASC, entry_index ASC`;
  const derived = deriveTrackedMetrics(
    tradeRows.map((r: any) => ({
      signature: r.signature,
      entryIndex: r.entry_index,
      activityType: r.activity_type,
      normalizedMint: r.normalized_mint,
      tokenDecimals: r.token_decimals,
      quantityDeltaAtomic: r.quantity_delta_atomic,
      valueSolLamports: r.value_sol_lamports,
      swapFeeLamports: r.swap_fee_lamports,
      occurredAt: r.occurred_at,
    })),
    { syncState: entry.syncState === 'ready' ? 'ready' : 'incomplete', historyIncomplete: entry.metrics.historyIncomplete },
  );
  const m = entry.metrics;
  console.log('derived', JSON.stringify({ ...derived, realizedKnownLamports: derived.realizedKnownLamports?.toString() ?? null, portions: undefined, perEntryBasis: undefined }));
  console.log('snapshot', JSON.stringify(m));
  check('snapshot recomputes from saved trades', Boolean(m)
    && derived.totalTradeCount === m.totalTradeCount
    && derived.closedTradeCount === m.closedTradeCount
    && derived.winCount === m.winCount
    && derived.lossCount === m.lossCount
    && (derived.realizedKnownLamports?.toString() ?? null) === m.realizedKnownLamports
    && derived.basisStatus === m.basisStatus
    && derived.averageHoldSeconds === m.averageHoldSeconds
    && (derived.firstTradeAt?.toISOString() ?? null) === m.firstTradeAt
    && (derived.lastTradeAt?.toISOString() ?? null) === m.lastTradeAt
    && (derived.lastActiveAt?.toISOString() ?? null) === m.lastActiveAt
    && derived.eligible === m.eligible);

  // Paged trades endpoint walks the same rows.
  let cursor: string | null = null;
  let fetched = 0;
  for (;;) {
    const page = await api(`/api/tracked-wallets/${entryId}/trades?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { token });
    if (page.status !== 200) {
      check('trades page returns 200', false);
      break;
    }
    fetched += page.json.trades.length;
    cursor = page.json.nextCursor;
    if (!cursor) break;
  }
  check('trades endpoint returns every saved trade', fetched === tradeRows.length);

  const syncAgain = await api(`/api/tracked-wallets/${entryId}/sync`, { method: 'POST', token });
  check('sync request joins, enqueues, or cools down honestly', [200, 202, 429].includes(syncAgain.status));

  const removed = await api(`/api/tracked-wallets/${entryId}`, { method: 'DELETE', token });
  check('delete returns 204', removed.status === 204);
  const removedAgain = await api(`/api/tracked-wallets/${entryId}`, { method: 'DELETE', token });
  check('repeat delete returns 204', removedAgain.status === 204);
  const gone = await api(`/api/tracked-wallets/${entryId}`, { token });
  check('deleted entry reads 404', gone.status === 404);
}

main()
  .catch((error) => {
    console.error(error);
    failures += 1;
  })
  .finally(async () => {
    await sql`DELETE FROM users WHERE email = ${EMAIL}`;
    console.log('Throwaway user cleaned up.');
    await sql.end({ timeout: 5 });
    console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
