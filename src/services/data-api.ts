import { z } from 'zod';

// One request wrapper for every read surface in the app. It owns the URL rules,
// the timeout, the error envelope, and the retry policy so screens never have
// to implement those concerns again.

export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_RETRIES = 2;
export const RETRY_BASE_MS = 250;
export const RETRY_CAP_MS = 2_000;

const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2', '[::1]', '::1']);

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string(),
  }),
});

export type ApiErrorEnvelope = z.infer<typeof ApiErrorSchema>;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Existing callers keep the old name while the app moves to one error type.
export { ApiError as MarketApiError };

export const OFFLINE_CODES = new Set(['NETWORK_ERROR', 'REQUEST_TIMEOUT']);

export function isOfflineError(error: unknown): boolean {
  return error instanceof ApiError && OFFLINE_CODES.has(error.code);
}

export function isRetryableError(error: unknown): boolean {
  return (
    isOfflineError(error) ||
    (error instanceof ApiError && error.status === 503 && error.code === 'MARKET_UNAVAILABLE')
  );
}

export function retryDelayCap(attempt: number): number {
  return Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** attempt);
}

export function retryDelayWithJitter(attempt: number, random: () => number = Math.random): number {
  return random() * retryDelayCap(attempt);
}

function getApiUrl(path: string): string {
  const configuredOrigin = process.env.EXPO_PUBLIC_API_URL?.trim();

  if (!configuredOrigin) {
    if (typeof window !== 'undefined') {
      return path;
    }
    throw new ApiError(
      'EXPO_PUBLIC_API_URL must be configured for native builds.',
      0,
      'API_NOT_CONFIGURED',
    );
  }

  let origin: URL;
  try {
    origin = new URL(configuredOrigin);
  } catch {
    throw new ApiError(
      'EXPO_PUBLIC_API_URL must be a valid absolute URL.',
      0,
      'INVALID_API_URL',
    );
  }

  const isSecure = origin.protocol === 'https:';
  const isLocalHttp = origin.protocol === 'http:' && LOCAL_HTTP_HOSTS.has(origin.hostname);
  if (!isSecure && !isLocalHttp) {
    throw new ApiError(
      'The API URL must use HTTPS outside local development.',
      0,
      'INSECURE_API_URL',
    );
  }

  return new URL(path, origin).toString();
}

function abortError(): Error {
  const error = new Error('The request was cancelled.');
  error.name = 'AbortError';
  return error;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithTimeout(
  url: string,
  signal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) throw abortError();
    signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new ApiError('The request took too long.', 0, 'REQUEST_TIMEOUT');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

function throwWithEnvelope(body: unknown, status: number): never {
  const parsed = ApiErrorSchema.safeParse(body);
  if (parsed.success) {
    throw new ApiError(parsed.data.error.message, status, parsed.data.error.code);
  }
  throw new ApiError('The server returned an unexpected response.', 0, 'UNKNOWN');
}

async function performRequest<T>(url: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetchWithTimeout(url, signal);
  } catch (error) {
    if (error instanceof ApiError || (error instanceof Error && error.name === 'AbortError')) {
      throw error;
    }
    throw new ApiError('The server could not be reached.', 0, 'NETWORK_ERROR');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('The server returned an invalid response.', response.status, 'INVALID_RESPONSE');
  }

  // The error envelope is checked first, including on a successful status.
  if (!response.ok) {
    throwWithEnvelope(body, response.status);
  }
  const envelope = ApiErrorSchema.safeParse(body);
  if (envelope.success) {
    throwWithEnvelope(body, response.status);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError('The server returned an invalid response.', response.status, 'INVALID_RESPONSE');
  }
  return parsed.data;
}

export async function requestJson<T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  const url = getApiUrl(path);

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await performRequest(url, schema, signal);
    } catch (error) {
      if (attempt >= MAX_RETRIES || !isRetryableError(error)) {
        throw error;
      }
      await delay(retryDelayWithJitter(attempt), signal);
    }
  }
}
