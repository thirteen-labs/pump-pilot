import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../src/services/data-api';
import {
  createPaperIdempotencyKey,
  createServerPaperOrder,
  fetchServerPaperAccount,
  fetchServerPaperCash,
  fetchServerPaperOrders,
  flattenCashPages,
  flattenOrderPages,
  isAmbiguousPaperError,
  moveServerPaperCash,
  PaperCashKeyStore,
  paperApiErrorMessage,
} from '../../src/features/portfolio/server-client';
import { paperIdempotencyKeySchema } from '../../src/features/portfolio/contracts';

const MINT = 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump';
const TOKEN = 'test-access-token';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

function envelope(code: string, message = 'server said no') {
  return { error: { code, message } };
}

const accountBody = {
  mode: 'paper',
  cashLamports: '1500000000',
  positions: [
    {
      mint: MINT,
      symbol: 'EXMPL',
      name: 'Example Token',
      tokenDecimals: 6,
      quantityAtomic: '1000',
      costBasisLamports: '500000000',
      realizedPnlLamports: '0',
    },
  ],
  swapFeeLamports: '0',
  feeModel: 'zero-swap-fee-v1',
};

const orderBody = {
  id: '11111111-1111-4111-8111-111111111111',
  idempotencyKey: 'order-test1234',
  mint: MINT,
  side: 'buy',
  status: 'filled',
  tokenQuantityAtomic: '1788333',
  tokenDecimals: 6,
  grossSolLamports: '50000000',
  swapFeeLamports: '0',
  feeModel: 'zero-swap-fee-v1',
  spotSolPerToken: '0.000028',
  virtualSolLamports: '2000000000',
  virtualTokenAtomic: '2000000000000',
  bondingCurve: '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc',
  occurredAt: '2026-12-11T10:00:00.000Z',
  createdAt: '2026-12-11T10:00:00.000Z',
  duplicate: false,
};

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:3000';
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

describe('server paper client reads', () => {
  it('fetches the account with the bearer token and parses it', async () => {
    fetchMock.mockResolvedValue(jsonResponse(accountBody));

    const account = await fetchServerPaperAccount(TOKEN);

    expect(account.cashLamports).toBe('1500000000');
    expect(account.positions[0]?.symbol).toBe('EXMPL');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:3000/api/paper/account');
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
  });

  it('fetches order history with limit and cursor query params', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ orders: [orderBody], nextCursor: 'abc' }));

    const page = await fetchServerPaperOrders(TOKEN, { limit: 5, cursor: 'xyz' });

    expect(page.orders).toHaveLength(1);
    expect(page.nextCursor).toBe('abc');
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('http://127.0.0.1:3000/api/paper/orders?limit=5&cursor=xyz');
  });
});

describe('server paper client mutations', () => {
  it('posts an order once and parses the fill', async () => {
    fetchMock.mockResolvedValue(jsonResponse(orderBody, { status: 201 }));

    const result = await createServerPaperOrder(TOKEN, {
      idempotencyKey: 'order-test1234',
      mint: MINT,
      side: 'buy',
      solLamports: '50000000',
    });

    expect(result.status).toBe('filled');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/paper/orders');
    expect(JSON.parse(String(init.body))).toEqual({
      idempotencyKey: 'order-test1234',
      mint: MINT,
      side: 'buy',
      solLamports: '50000000',
    });
  });

  it('never retries a mutation on a 503 (single attempt)', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(envelope('PAPER_PRICE_UNAVAILABLE'), { status: 503 }),
    );

    await expect(
      createServerPaperOrder(TOKEN, {
        idempotencyKey: 'order-test1234',
        mint: MINT,
        side: 'buy',
        solLamports: '50000000',
      }),
    ).rejects.toMatchObject({ code: 'PAPER_PRICE_UNAVAILABLE', status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('posts cash movements and parses duplicate results', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          idempotencyKey: 'cash-test12345',
          direction: 'deposit',
          amountLamports: '1000000000',
          cashLamports: '2500000000',
          occurredAt: '2026-12-11T10:00:00.000Z',
          duplicate: true,
        },
        { status: 200 },
      ),
    );

    const result = await moveServerPaperCash(TOKEN, {
      idempotencyKey: 'cash-test12345',
      direction: 'deposit',
      amountLamports: '1000000000',
    });

    expect(result.duplicate).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(((init.headers ?? {}) as Record<string, string>).Authorization)).toBe(`Bearer ${TOKEN}`);
  });

  it('surfaces domain rejections as ApiError with the server code', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(envelope('PAPER_INSUFFICIENT_CASH', 'Insufficient paper cash.'), { status: 422 }),
    );

    await expect(
      moveServerPaperCash(TOKEN, {
        idempotencyKey: 'cash-test12345',
        direction: 'withdraw',
        amountLamports: '999999999999',
      }),
    ).rejects.toMatchObject({ code: 'PAPER_INSUFFICIENT_CASH', status: 422 });
  });
});

describe('createPaperIdempotencyKey', () => {
  it('produces schema-valid, distinct keys', () => {
    const a = createPaperIdempotencyKey('order', () => 0.25, () => 1_700_000_000_000);
    const b = createPaperIdempotencyKey('order', () => 0.75, () => 1_700_000_000_000);
    expect(paperIdempotencyKeySchema.safeParse(a).success).toBe(true);
    expect(paperIdempotencyKeySchema.safeParse(b).success).toBe(true);
    expect(a).not.toBe(b);
    expect(a.startsWith('order-')).toBe(true);
  });
});

describe('PaperCashKeyStore', () => {
  it('reuses the key for the same intent and rotates on change or clear', () => {
    const store = new PaperCashKeyStore();
    const first = store.keyFor('deposit', '1000000000');
    expect(store.keyFor('deposit', '1000000000')).toBe(first);
    expect(store.keyFor('withdraw', '1000000000')).not.toBe(first);
    const secondAmount = store.keyFor('deposit', '2000000000');
    expect(secondAmount).not.toBe(first);
    store.clear('deposit', '2000000000');
    // After a confirmed success the next identical deposit is a new intent.
    expect(store.keyFor('deposit', '2000000000')).not.toBe(secondAmount);
  });

  it('reuses the original key when an intent is revisited after other moves', () => {
    const store = new PaperCashKeyStore();
    const first = store.keyFor('deposit', '1000000000');
    // An ambiguous failure, then edits to other intents...
    store.keyFor('withdraw', '1000000000');
    store.keyFor('deposit', '500000000');
    // ...then back to the original intent: same key, so the server
    // dedupes instead of moving cash twice.
    expect(store.keyFor('deposit', '1000000000')).toBe(first);
    // Clearing one intent leaves the others pinned.
    store.clear('deposit', '1000000000');
    expect(store.keyFor('deposit', '1000000000')).not.toBe(first);
  });

  it('never evicts an unresolved intent key', () => {
    const store = new PaperCashKeyStore();
    const first = store.keyFor('deposit', '1000000000');
    for (let index = 0; index < 200; index += 1) {
      store.keyFor('deposit', String(2_000_000_000 + index));
    }
    expect(store.keyFor('deposit', '1000000000')).toBe(first);
  });
});

describe('page flattening', () => {
  it('accumulates order pages and drops ids repeated across a boundary', () => {
    const second = { ...orderBody, id: '22222222-2222-4222-8222-222222222222' };
    const orders = flattenOrderPages([
      { orders: [orderBody, second], nextCursor: 'c1' },
      { orders: [second], nextCursor: null },
    ] as never);
    expect(orders.map((o) => o.id)).toEqual([orderBody.id, second.id]);
  });

  it('accumulates cash pages deduped by idempotency key', () => {
    const deposit = {
      idempotencyKey: 'cash-aaa1111',
      direction: 'deposit' as const,
      amountLamports: '1000000000',
      occurredAt: '2026-12-11T10:00:00.000Z',
    };
    const movements = flattenCashPages([
      { movements: [deposit], nextCursor: 'c1' },
      { movements: [deposit], nextCursor: null },
    ] as never);
    expect(movements).toEqual([deposit]);
  });

  it('fetches cash history with limit and cursor params', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        movements: [
          {
            idempotencyKey: 'cash-aaa1111',
            direction: 'deposit',
            amountLamports: '1000000000',
            occurredAt: '2026-12-11T10:00:00.000Z',
          },
        ],
        nextCursor: null,
      }),
    );
    const page = await fetchServerPaperCash(TOKEN, { limit: 5, cursor: 'xyz' });
    expect(page.movements).toHaveLength(1);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('http://127.0.0.1:3000/api/paper/cash?limit=5&cursor=xyz');
  });
});

describe('isAmbiguousPaperError', () => {
  it('treats lost replies and unusable responses as ambiguous', () => {
    expect(isAmbiguousPaperError(new ApiError('offline', 0, 'NETWORK_ERROR'))).toBe(true);
    expect(isAmbiguousPaperError(new ApiError('timeout', 0, 'TIMEOUT'))).toBe(true);
    expect(isAmbiguousPaperError(new ApiError('bad body', 200, 'INVALID_RESPONSE'))).toBe(true);
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    expect(isAmbiguousPaperError(abort)).toBe(true);
  });

  it('treats received error responses as definite outcomes', () => {
    expect(isAmbiguousPaperError(new ApiError('no cash', 422, 'PAPER_INSUFFICIENT_CASH'))).toBe(false);
    expect(isAmbiguousPaperError(new ApiError('down', 503, 'PAPER_UNAVAILABLE'))).toBe(false);
    expect(isAmbiguousPaperError(new ApiError('nope', 401, 'SESSION_INVALID'))).toBe(false);
    expect(isAmbiguousPaperError(new Error('boom'))).toBe(false);
  });
});

describe('paperApiErrorMessage', () => {
  it('maps session end, rate limit, and offline errors', () => {
    expect(paperApiErrorMessage(new ApiError('no', 401, 'SESSION_INVALID'))).toContain('session is no longer valid');
    expect(paperApiErrorMessage(new ApiError('no', 401, 'UNAUTHENTICATED'))).toContain('session is no longer valid');
    expect(paperApiErrorMessage(new ApiError('slow down', 429, 'RATE_LIMITED', 30))).toContain('30 seconds');
    expect(paperApiErrorMessage(new ApiError('offline', 0, 'NETWORK_ERROR'))).toContain('reach the server');
  });

  it('passes explicit domain messages through and collapses server failures', () => {
    expect(
      paperApiErrorMessage(new ApiError('Insufficient paper cash. Deposit paper SOL first.', 422, 'PAPER_INSUFFICIENT_CASH')),
    ).toBe('Insufficient paper cash. Deposit paper SOL first.');
    expect(paperApiErrorMessage(new ApiError('x', 503, 'PAPER_PRICE_UNAVAILABLE'))).toContain('price is temporarily unavailable');
    expect(paperApiErrorMessage(new ApiError('x', 503, 'PAPER_UNAVAILABLE'))).toContain('temporarily unavailable');
    expect(paperApiErrorMessage(new ApiError('boom', 500, 'UNKNOWN'))).toContain('temporarily unavailable');
    expect(paperApiErrorMessage(new Error('boom'))).toContain('temporarily unavailable');
  });
});
