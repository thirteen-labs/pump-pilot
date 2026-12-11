import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { readServerConfig } from '../src/server/config';
import { decodeBondingCurveReserves } from '../src/server/market/pricing';
import { SolanaRpcClient } from '../src/server/market/solana-rpc';

if (existsSync('.env')) loadEnvFile('.env');

const MINT = '5UYNJccpDw2182ybhfSojEbs9S4rUy5zen8DYhFGpump';
const CURVE = 'EwxUL662vht2akJyQABXXChZwuoGGZoisTm67VqTH8dq';
const TOP = 'Egqto6Z1V3HVLyzxpi3bChWxgrWjFjsYxbBEEtY8sdTv';

async function rpc(endpoint: string, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const envelope = (await response.json()) as { result?: unknown; error?: { message: string } };
  if (envelope.error) throw new Error(envelope.error.message);
  return envelope.result;
}

async function main(): Promise<void> {
  const config = readServerConfig();
  const endpoint = config.SOLANA_RPC_HTTP_URL;
  const rpcClient = new SolanaRpcClient(endpoint);

  const curveAccount = await rpcClient.getAccountInfoBase64(CURVE);
  if (!curveAccount) throw new Error('curve missing');
  const reserves = decodeBondingCurveReserves(curveAccount.dataBase64);
  console.info(JSON.stringify({ event: 'curve', owner: curveAccount.owner, reserves: {
    virtualTokenAtomic: reserves.virtualTokenAtomic.toString(),
    virtualSolLamports: reserves.virtualSolLamports.toString(),
    realTokenAtomic: reserves.realTokenAtomic.toString(),
    realSolLamports: reserves.realSolLamports.toString(),
    totalSupplyAtomic: reserves.totalSupplyAtomic.toString(),
    complete: reserves.complete,
  } }));

  const topInfo = await rpc(endpoint, 'getAccountInfo', [
    TOP,
    { commitment: 'confirmed', encoding: 'jsonParsed' },
  ]) as { value: { owner: string; data: { program: string; parsed: { info: Record<string, unknown> } } } } | null;
  console.info(JSON.stringify({ event: 'topAccount', value: topInfo?.value ?? null }));

  const mintInfo = await rpc(endpoint, 'getAccountInfo', [
    MINT,
    { commitment: 'confirmed', encoding: 'jsonParsed' },
  ]) as { value: { owner: string; data: { parsed: { info: Record<string, unknown> } } } } | null;
  console.info(JSON.stringify({ event: 'mintAccount', owner: mintInfo?.value?.owner, info: mintInfo?.value?.data.parsed.info }));

  const curveParsed = await rpc(endpoint, 'getAccountInfo', [
    CURVE,
    { commitment: 'confirmed', encoding: 'jsonParsed' },
  ]);
  console.info(JSON.stringify({ event: 'curveParsed', value: curveParsed }));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Probe failed.');
  process.exitCode = 1;
});
