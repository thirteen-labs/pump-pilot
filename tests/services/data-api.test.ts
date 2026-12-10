import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { ApiError, requestJson, requestJsonCommand, requestNoContent } from '../../src/services/data-api';

const OkSchema = z.object({ ok: z.literal(true) });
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

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:3000';
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

describe('requestJsonCommand (single attempt mutations)', () => {
  it('posts once with body and headers and parses the response', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));
    const result = await requestJsonCommand('/api/auth/sign-in', OkSchema, {
      method: 'POST',
      body: { email: 'jane@example.com' },
      headers: { Authorization: 'Bearer token-1' },
    });
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:3000/api/auth/sign-in');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ email: 'jane@example.com' }));
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-1' });
  });

  it('never retries a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(
      requestJsonCommand('/api/auth/sign-in', OkSchema, { method: 'POST', body: {} }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never retries a retryable looking 503', async () => {
    fetchMock.mockResolvedValue(jsonResponse(envelope('MARKET_UNAVAILABLE'), { status: 503 }));
    await expect(
      requestJsonCommand('/api/tokens', OkSchema, { method: 'POST', body: {} }),
    ).rejects.toMatchObject({ code: 'MARKET_UNAVAILABLE', status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('passes Retry-After through on rate limit errors', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(envelope('RATE_LIMITED', 'slow down'), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '42' },
      }),
    );
    const error = await requestJsonCommand('/api/auth/sign-in', OkSchema, { method: 'POST', body: {} }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'RATE_LIMITED', status: 429, retryAfterSeconds: 42 });
  });

  it('rejects an error envelope even on a 200 response', async () => {
    fetchMock.mockResolvedValue(jsonResponse(envelope('SESSION_INVALID')));
    await expect(
      requestJsonCommand('/api/auth/refresh', OkSchema, { method: 'POST', body: {} }),
    ).rejects.toMatchObject({ code: 'SESSION_INVALID', status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails before fetching when the native API URL is not configured', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    await expect(
      requestJsonCommand('/api/auth/sign-in', OkSchema, { method: 'POST', body: {} }),
    ).rejects.toMatchObject({ code: 'API_NOT_CONFIGURED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('requestJson (GET reads)', () => {
  it('retries network failures and then succeeds', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    await expect(requestJson('/api/tokens', OkSchema)).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry non-retryable errors', async () => {
    fetchMock.mockResolvedValue(jsonResponse(envelope('VALIDATION_FAILED'), { status: 400 }));
    await expect(requestJson('/api/tokens', OkSchema)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 400,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('requestNoContent (204 commands)', () => {
  it('resolves on 204', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(
      requestNoContent('/api/auth/sign-out', {
        method: 'POST',
        headers: { Authorization: 'Bearer token-1' },
      }),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces the error envelope with its real status', async () => {
    fetchMock.mockResolvedValue(jsonResponse(envelope('SESSION_INVALID'), { status: 401 }));
    await expect(
      requestNoContent('/api/auth/sign-out', { method: 'POST' }),
    ).rejects.toMatchObject({ code: 'SESSION_INVALID', status: 401 });
  });
});
