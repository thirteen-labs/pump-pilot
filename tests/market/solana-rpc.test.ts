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
