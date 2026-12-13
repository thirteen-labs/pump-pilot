import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { createRequestHandler } from 'expo-server/adapter/http';
import { readServerConfig } from '../src/server/config';
import { safeErrorMessage } from '../src/server/logging';
import { closeDatabase, getDatabase } from '../src/server/database/client';
import { runLiveSyncWorker } from '../src/server/live/worker';
import { runLiveReconcileWorker } from '../src/server/live/reconcile';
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
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Accept, Authorization, Content-Type');
    response.setHeader('Access-Control-Max-Age', '86400');
    response.writeHead(204);
    response.end();
    return true;
  }
  return false;
}

/**
 * The Expo adapter serves HTML and API routes from `dist/server`, but it
 * does not serve the exported client assets in `dist/client`. Serve those
 * hashed JS/CSS/font files from this same origin so the production web
 * build can actually boot; API and page routes fall through to the adapter.
 */
const clientBuild = path.join(process.cwd(), 'dist', 'client');
const STATIC_CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serveStaticClient(
  request: import('node:http').IncomingMessage,
  response: import('node:http').ServerResponse,
): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (!request.url) return false;

  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    return false;
  }
  if (pathname.startsWith('/api/')) return false;

  const relative = pathname.replace(/^\/+/, '');
  if (!relative) return false;

  const filePath = path.resolve(clientBuild, relative);
  if (filePath !== clientBuild && !filePath.startsWith(`${clientBuild}${path.sep}`)) {
    return false;
  }

  let stat: ReturnType<typeof statSync>;
  try {
    stat = statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;

  const extension = path.extname(filePath).toLowerCase();
  response.setHeader(
    'Content-Type',
    STATIC_CONTENT_TYPES[extension] ?? 'application/octet-stream',
  );
  const immutable = pathname.startsWith('/_expo/static/') || pathname.startsWith('/assets/');
  response.setHeader(
    'Cache-Control',
    immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
  );
  response.setHeader('Content-Length', String(stat.size));
  response.writeHead(200);
  if (request.method === 'HEAD') {
    response.end();
  } else {
    const stream = createReadStream(filePath);
    // A file removed between stat and open (redeploy mid-request)
    // must not crash the process: log and drop this response only.
    stream.on('error', (error) => {
      console.error(JSON.stringify({
        level: 'error',
        event: 'server.static.stream.failed',
        message: safeErrorMessage(error),
      }));
      response.destroy();
    });
    stream.pipe(response);
  }
  return true;
}

const server = createServer((request, response) => {
  if (applyDevCors(request, response)) return;
  if (serveStaticClient(request, response)) return;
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
const liveSyncWorker = runLiveSyncWorker(rpc, db, abortController.signal);
const liveReconcileWorker = runLiveReconcileWorker(rpc, db, abortController.signal);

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
  await liveSyncWorker;
  await liveReconcileWorker;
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
