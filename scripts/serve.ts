import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { createRequestHandler } from 'expo-server/adapter/http';
import { readServerConfig } from '../src/server/config';
import { safeErrorMessage } from '../src/server/logging';
import { closeDatabase, getDatabase } from '../src/server/database/client';
import { createMarketRepository } from '../src/server/market/repository';
import { SolanaRpcClient } from '../src/server/market/solana-rpc';
import { runMarketWorker } from '../src/server/market/worker';

if (existsSync('.env')) loadEnvFile('.env');

const config = readServerConfig();
const abortController = new AbortController();
const requestHandler = createRequestHandler({
  build: path.join(process.cwd(), 'dist', 'server'),
  environment: process.env.NODE_ENV,
  isDevelopment: process.env.NODE_ENV !== 'production',
});

// The Expo web dev server runs on a different origin than this API server,
// so browsers block its fetches unless the API allows that origin. Only the
// two local dev origins are allowed, and only for API paths. Native apps do
// not send an Origin header and are unaffected.
const DEV_CORS_ORIGINS = new Set([
  'http://localhost:8081',
  'http://127.0.0.1:8081',
]);

function applyDevCors(
  request: import('node:http').IncomingMessage,
  response: import('node:http').ServerResponse,
): boolean {
  const origin = request.headers.origin;
  if (
    !origin ||
    !DEV_CORS_ORIGINS.has(origin) ||
    !request.url?.startsWith('/api/')
  ) {
    return false;
  }

  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  if (request.method === 'OPTIONS') {
    response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Accept, Content-Type');
    response.setHeader('Access-Control-Max-Age', '86400');
    response.writeHead(204);
    response.end();
    return true;
  }
  return false;
}

const server = createServer((request, response) => {
  if (applyDevCors(request, response)) return;
  void requestHandler(request, response, (error?: unknown) => {
    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'server.request.failed',
        message: safeErrorMessage(error),
      }));
      if (!response.headersSent) {
        response.writeHead(500, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'The request could not be completed.' },
        }));
      }
    }
  });
});

const { db } = getDatabase();
const repository = createMarketRepository(db);
const rpc = new SolanaRpcClient(config.SOLANA_RPC_HTTP_URL);
const worker = runMarketWorker(
  rpc,
  repository,
  config.MARKET_POLL_INTERVAL_MS,
  abortController.signal,
);

server.listen(config.PORT, '0.0.0.0', () => {
  console.info(JSON.stringify({
    level: 'info',
    event: 'server.started',
    port: config.PORT,
  }));
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(JSON.stringify({ level: 'info', event: 'server.shutdown', signal }));
  abortController.abort();

  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  await worker;
  await closeDatabase();
}

process.once('SIGINT', () => void shutdown('SIGINT').catch((error: unknown) => {
  console.error(JSON.stringify({
    level: 'error',
    event: 'server.shutdown.failed',
    message: safeErrorMessage(error),
  }));
  process.exitCode = 1;
}));
process.once('SIGTERM', () => void shutdown('SIGTERM').catch((error: unknown) => {
  console.error(JSON.stringify({
    level: 'error',
    event: 'server.shutdown.failed',
    message: safeErrorMessage(error),
  }));
  process.exitCode = 1;
}));
