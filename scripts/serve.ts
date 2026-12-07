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
const server = createServer((request, response) => {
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
