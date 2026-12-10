import { describe, expect, it, vi } from 'vitest';
import {
  SolanaRpcClient,
  type FetchImplementation,
} from '../../src/server/market/solana-rpc';
import { PUMP_PROGRAM_ADDRESS } from '../../src/server/market/pump-program';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('SolanaRpcClient', () => {
  it('validates JSON RPC data and keeps failed signatures for checkpoint recovery', async () => {
    const fetchImplementation = vi.fn<FetchImplementation>()
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 1,
        result: [
          { signature: 'failed', slot: 2, err: { InstructionError: [0, 'Custom'] } },
          { signature: 'valid', slot: 1, err: null },
        ],
      }));
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      fetchImplementation,
    );

    await expect(rpc.getSignaturesBefore('cursor', 10)).resolves.toEqual([
      { signature: 'failed', slot: 2 },
      { signature: 'valid', slot: 1 },
    ]);

    const request = JSON.parse(String(fetchImplementation.mock.calls[0][1]?.body)) as {
      method: string;
      params: unknown[];
    };
    expect(request.method).toBe('getSignaturesForAddress');
    expect(request.params[0]).toBe(PUMP_PROGRAM_ADDRESS);
  });

  it('rejects an RPC response with a mismatched request identifier', async () => {
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      vi.fn<FetchImplementation>().mockResolvedValue(jsonResponse({
        jsonrpc: '2.0',
        id: 99,
        result: [],
      })),
    );

    await expect(rpc.getLatestSignature()).rejects.toThrow('invalid response');
  });

  it('requests version 1 transaction support when fetching a transaction', async () => {
    const fetchImplementation = vi.fn<FetchImplementation>()
      .mockResolvedValue(jsonResponse({
        jsonrpc: '2.0',
        id: 1,
        result: {
          slot: 42,
          meta: { err: null, logMessages: ['Program log: created'] },
        },
      }));
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      fetchImplementation,
    );

    await expect(rpc.getTransaction('signature-1')).resolves.toEqual({
      slot: 42,
      failed: false,
      logs: ['Program log: created'],
    });

    const request = JSON.parse(String(fetchImplementation.mock.calls[0][1]?.body)) as {
      method: string;
      params: [string, Record<string, unknown>];
    };
    expect(request.method).toBe('getTransaction');
    expect(request.params[0]).toBe('signature-1');
    expect(request.params[1]).toMatchObject({
      commitment: 'confirmed',
      encoding: 'json',
      maxSupportedTransactionVersion: 1,
    });
  });

  it('keeps the provider error reason when the RPC endpoint returns an error', async () => {
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      vi.fn<FetchImplementation>().mockResolvedValue(jsonResponse({
        jsonrpc: '2.0',
        id: 1,
        error: {
          code: -32015,
          message: 'Transaction version (1) is not supported by the requesting client.',
        },
      })),
    );

    await expect(rpc.getTransaction('signature-1')).rejects.toThrow(
      'Transaction version (1) is not supported',
    );
  });

  it('surfaces HTTP status and Retry-After for rate-limited responses', async () => {
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      vi.fn<FetchImplementation>().mockResolvedValue(new Response('slow down', {
        status: 429,
        headers: { 'Retry-After': '2' },
      })),
    );

    await expect(rpc.getTransaction('signature-1')).rejects.toMatchObject({
      name: 'SolanaRpcError',
      status: 429,
      retryAfterMs: 2000,
    });
  });

  it('fails explicitly when the RPC endpoint is unavailable', async () => {
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      vi.fn<FetchImplementation>().mockRejectedValue(new Error('offline')),
    );

    await expect(rpc.getLatestSignature()).rejects.toMatchObject({
      name: 'SolanaRpcError',
      method: 'getSignaturesForAddress',
      rpcCode: null,
    });
  });
});
