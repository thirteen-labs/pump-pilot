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

  it('keeps only finalized wallet signatures and sends no commitment option', async () => {
    const fetchImplementation = vi.fn<FetchImplementation>()
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 1,
        result: [
          { signature: 'confirmed-head', slot: 3, blockTime: 300, confirmationStatus: 'confirmed', err: null },
          { signature: 'finalized-one', slot: 2, blockTime: 200, confirmationStatus: 'finalized', err: null },
          { signature: 'no-status', slot: 1, blockTime: 100, err: null },
        ],
      }));
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      fetchImplementation,
    );

    await expect(rpc.getWalletSignatures('SomeWallet1111111111111111111111111111111', null, 10))
      .resolves.toEqual([
        { signature: 'finalized-one', slot: 2, blockTime: 200 },
        { signature: 'no-status', slot: 1, blockTime: 100 },
      ]);

    const request = JSON.parse(String(fetchImplementation.mock.calls[0][1]?.body)) as {
      params: [string, Record<string, unknown>];
    };
    expect(request.params[1]).toEqual({ limit: 10 });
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

  it('reads mint authority facts from the parsed mint account (spec 0019)', async () => {
    const fetchImplementation = vi.fn<FetchImplementation>()
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 1,
        result: {
          value: {
            data: {
              parsed: {
                info: {
                  decimals: 6,
                  mintAuthority: null,
                  freezeAuthority: 'CreatorAddress1111111111111111111111111',
                  supply: '1000000000000000',
                  isInitialized: true,
                },
              },
            },
          },
        },
      }));
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      fetchImplementation,
    );

    await expect(rpc.getTokenRiskData('mint-address')).resolves.toEqual({
      mintAuthority: null,
      freezeAuthority: 'CreatorAddress1111111111111111111111111',
      supplyAtomic: '1000000000000000',
    });

    const request = JSON.parse(String(fetchImplementation.mock.calls[0][1]?.body)) as {
      method: string;
      params: [string, Record<string, unknown>];
    };
    expect(request.method).toBe('getAccountInfo');
    expect(request.params[0]).toBe('mint-address');
    expect(request.params[1]).toMatchObject({ encoding: 'jsonParsed' });
  });

  it('computes holder concentration excluding the curve vault (spec 0019)', async () => {
    // Verified on-chain pair (probe 2026-12-11): this curve/mint vault ATA
    // is Egqto6... and holds 90% here, so the top non-vault holder is 5%.
    const fetchImplementation = vi.fn<FetchImplementation>()
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 1,
        result: {
          value: [
            {
              address: 'Egqto6Z1V3HVLyzxpi3bChWxgrWjFjsYxbBEEtY8sdTv',
              amount: '900000',
              decimals: 6,
              uiAmount: 0.9,
            },
            {
              address: 'CreatorAddress1111111111111111111111111',
              amount: '50000',
              decimals: 6,
              uiAmount: 0.05,
            },
          ],
        },
      }));
    const rpc = new SolanaRpcClient(
      'https://rpc.example.invalid',
      fetchImplementation,
    );

    await expect(
      rpc.getHolderConcentration(
        '5UYNJccpDw2182ybhfSojEbs9S4rUy5zen8DYhFGpump',
        'EwxUL662vht2akJyQABXXChZwuoGGZoisTm67VqTH8dq',
        '1000000',
      ),
    ).resolves.toEqual({
      topHolderShareBps: 500,
      largestAccountsReturned: 2,
      vaultExcluded: true,
    });

    const request = JSON.parse(String(fetchImplementation.mock.calls[0][1]?.body)) as {
      method: string;
    };
    expect(request.method).toBe('getTokenLargestAccounts');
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
