import { existsSync, readFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

/**
 * HTTP smoke for server paper routes (spec 0018) against the locally
 * running server. Expects `work/smoke-paper-setup.ts` to have run.
 * Prints one PASS/FAIL line per check and exits non-zero on failure.
 */

if (existsSync('.env')) loadEnvFile('.env');

const base = `http://127.0.0.1:${process.env.PORT ?? 3000}`;
const { token, mints } = JSON.parse(
  readFileSync('work/smoke-paper-session.json', 'utf8'),
) as { token: string; mints: string[] };

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  console.info(`${condition ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!condition) failures += 1;
}

async function call(
  method: string,
  path: string,
  body?: unknown,
  authed = true,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(authed ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: response.status, json };
}

async function main(): Promise<void> {
  const noAuth = await call('GET', '/api/paper/account', undefined, false);
  check('unauthenticated account is 401', noAuth.status === 401, `status ${noAuth.status}`);

  const empty = await call('GET', '/api/paper/account');
  check(
    'empty account is 200 with zero cash and no positions',
    empty.status === 200 && empty.json.cashLamports === '0' && Array.isArray(empty.json.positions),
    JSON.stringify(empty.json),
  );

  const deposit = await call('POST', '/api/paper/cash', {
    idempotencyKey: 'smoke-deposit-0001',
    direction: 'deposit',
    amountLamports: '2000000000',
  });
  check('deposit 2 SOL -> 201 cash 2000000000', deposit.status === 201 && deposit.json.cashLamports === '2000000000', JSON.stringify(deposit.json));

  const depositRetry = await call('POST', '/api/paper/cash', {
    idempotencyKey: 'smoke-deposit-0001',
    direction: 'deposit',
    amountLamports: '2000000000',
  });
  check('deposit retry -> 200 duplicate', depositRetry.status === 200 && depositRetry.json.duplicate === true, JSON.stringify(depositRetry.json));

  const depositConflict = await call('POST', '/api/paper/cash', {
    idempotencyKey: 'smoke-deposit-0001',
    direction: 'deposit',
    amountLamports: '1000000000',
  });
  const conflictCode = (depositConflict.json.error as { code?: string } | undefined)?.code;
  check('deposit key reuse with different amount -> 409', depositConflict.status === 409 && conflictCode === 'PAPER_CASH_CONFLICT', JSON.stringify(depositConflict.json));

  // Buy against the first candidate mint whose curve is still fresh.
  let buyJson: Record<string, unknown> | null = null;
  let boughtMint = '';
  for (const mint of mints) {
    const attempt = await call('POST', '/api/paper/orders', {
      idempotencyKey: 'smoke-buy-00000001',
      mint,
      side: 'buy',
      solLamports: '50000000',
    });
    if (attempt.status === 201) {
      buyJson = attempt.json;
      boughtMint = mint;
      break;
    }
    console.info(`buy candidate ${mint} -> ${attempt.status} ${JSON.stringify(attempt.json)}`);
  }
  check('buy 0.05 SOL -> 201 filled at spot, zero fee stated', buyJson !== null && buyJson.status === 'filled' && buyJson.swapFeeLamports === '0' && buyJson.feeModel === 'zero-swap-fee-v1', JSON.stringify(buyJson));
  if (!buyJson) throw new Error('no fresh mint available for buy smoke');

  const buyRetry = await call('POST', '/api/paper/orders', {
    idempotencyKey: 'smoke-buy-00000001',
    mint: boughtMint,
    side: 'buy',
    solLamports: '50000000',
  });
  check('buy retry -> 200 duplicate same id', buyRetry.status === 200 && buyRetry.json.duplicate === true && buyRetry.json.id === buyJson.id, JSON.stringify(buyRetry.json));

  const buyConflict = await call('POST', '/api/paper/orders', {
    idempotencyKey: 'smoke-buy-00000001',
    mint: boughtMint,
    side: 'buy',
    solLamports: '60000000',
  });
  check('buy key reuse with different amount -> 409', buyConflict.status === 409, JSON.stringify(buyConflict.json));

  const tooBig = await call('POST', '/api/paper/orders', {
    idempotencyKey: 'smoke-buy-too-big1',
    mint: boughtMint,
    side: 'buy',
    solLamports: '999000000000',
  });
  const tooBigCode = (tooBig.json.error as { code?: string } | undefined)?.code;
  check('buy above cash -> 422 PAPER_INSUFFICIENT_CASH', tooBig.status === 422 && tooBigCode === 'PAPER_INSUFFICIENT_CASH', JSON.stringify(tooBig.json));

  const quantity = BigInt(String(buyJson.tokenQuantityAtomic));
  const half = quantity / 2n;
  const sell = await call('POST', '/api/paper/orders', {
    idempotencyKey: 'smoke-sell-0000001',
    mint: boughtMint,
    side: 'sell',
    tokenAtomic: half.toString(),
  });
  check('sell half position -> 201 filled', sell.status === 201 && sell.json.status === 'filled', JSON.stringify(sell.json));

  const oversell = await call('POST', '/api/paper/orders', {
    idempotencyKey: 'smoke-sell-over01',
    mint: boughtMint,
    side: 'sell',
    tokenAtomic: (quantity * 2n).toString(),
  });
  const oversellCode = (oversell.json.error as { code?: string } | undefined)?.code;
  check('sell above position -> 422 PAPER_INSUFFICIENT_POSITION', oversell.status === 422 && oversellCode === 'PAPER_INSUFFICIENT_POSITION', JSON.stringify(oversell.json));

  const account = await call('GET', '/api/paper/account');
  const positions = account.json.positions as Array<Record<string, unknown>> | undefined;
  check(
    'account shows remaining position and reduced cash',
    account.status === 200 &&
      Array.isArray(positions) &&
      positions.some((p) => p.mint === boughtMint && p.quantityAtomic === (quantity - half).toString()),
    JSON.stringify(account.json),
  );

  const orders = await call('GET', '/api/paper/orders?limit=10');
  const orderList = orders.json.orders as unknown[] | undefined;
  check('order history lists buy+sell', orders.status === 200 && Array.isArray(orderList) && orderList.length >= 2, `count ${orderList?.length}`);

  const badCursor = await call('GET', '/api/paper/orders?cursor=garbage!!');
  check('invalid cursor -> 400', badCursor.status === 400, `status ${badCursor.status}`);

  console.info(failures === 0 ? 'SMOKE OK' : `SMOKE FAILURES: ${failures}`);
  process.exitCode = failures === 0 ? 0 : 1;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Smoke failed.');
  process.exitCode = 1;
});
