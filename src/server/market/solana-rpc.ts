import { z } from 'zod';
import { PUMP_PROGRAM_ADDRESS } from './pump-program';

export type FetchImplementation = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

const signatureInfoSchema = z.object({
  signature: z.string().min(1),
  slot: z.number().int().nonnegative(),
  err: z.unknown().nullable(),
});

const transactionSchema = z.object({
  slot: z.number().int().nonnegative(),
  meta: z.object({
    err: z.unknown().nullable(),
    logMessages: z.array(z.string()).nullable(),
  }).nullable(),
});

export interface RpcSignature {
  signature: string;
  slot: number;
}

export interface RpcTransaction {
  slot: number;
  failed: boolean;
  logs: string[];
}

export class SolanaRpcError extends Error {
  constructor(
    readonly method: string,
    readonly rpcCode: number | null,
    message: string,
  ) {
    super(message);
    this.name = 'SolanaRpcError';
  }
}

export class SolanaRpcClient {
  private requestId = 0;

  constructor(
    private readonly endpoint: string,
    private readonly fetchImplementation: FetchImplementation = fetch,
  ) {}

  private async request<T>(
    method: string,
    params: unknown[],
    resultSchema: z.ZodType<T>,
  ): Promise<T> {
    const requestId = ++this.requestId;
    let response: Response;
    try {
      response = await this.fetchImplementation(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: requestId,
          method,
          params,
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new SolanaRpcError(method, null, `Solana RPC ${method} could not be reached.`);
    }

    if (!response.ok) {
      throw new SolanaRpcError(
        method,
        null,
        `Solana RPC ${method} returned HTTP ${response.status}.`,
      );
    }

    let envelope: unknown;
    try {
      envelope = await response.json();
    } catch {
      throw new SolanaRpcError(method, null, `Solana RPC ${method} returned invalid JSON.`);
    }

    const envelopeSchema = z.object({
      jsonrpc: z.literal('2.0'),
      id: z.number(),
      result: z.unknown().optional(),
      error: z.object({ code: z.number(), message: z.string() }).optional(),
    });
    const parsedEnvelope = envelopeSchema.safeParse(envelope);
    if (!parsedEnvelope.success || parsedEnvelope.data.id !== requestId) {
      throw new SolanaRpcError(method, null, `Solana RPC ${method} returned an invalid response.`);
    }

    if (parsedEnvelope.data.error) {
      throw new SolanaRpcError(
        method,
        parsedEnvelope.data.error.code,
        `Solana RPC ${method} failed with code ${parsedEnvelope.data.error.code}.`,
      );
    }

    const parsedResult = resultSchema.safeParse(parsedEnvelope.data.result);
    if (!parsedResult.success) {
      throw new SolanaRpcError(method, null, `Solana RPC ${method} returned invalid data.`);
    }
    return parsedResult.data;
  }

  async getLatestSignature(): Promise<RpcSignature | null> {
    const signatures = await this.request(
      'getSignaturesForAddress',
      [PUMP_PROGRAM_ADDRESS, { commitment: 'confirmed', limit: 1 }],
      z.array(signatureInfoSchema),
    );
    const latest = signatures[0];
    return latest ? { signature: latest.signature, slot: latest.slot } : null;
  }

  async getSignaturesBefore(
    before: string | null,
    limit: number,
  ): Promise<RpcSignature[]> {
    const options: { commitment: string; limit: number; before?: string } = {
      commitment: 'confirmed',
      limit,
    };
    if (before) options.before = before;

    const signatures = await this.request(
      'getSignaturesForAddress',
      [PUMP_PROGRAM_ADDRESS, options],
      z.array(signatureInfoSchema),
    );

    return signatures.map(({ signature, slot }) => ({ signature, slot }));
  }

  async getTransaction(signature: string): Promise<RpcTransaction | null> {
    const result = await this.request(
      'getTransaction',
      [
        signature,
        {
          commitment: 'confirmed',
          encoding: 'json',
          maxSupportedTransactionVersion: 0,
        },
      ],
      transactionSchema.nullable(),
    );

    if (!result) return null;
    return {
      slot: result.slot,
      failed: result.meta?.err !== null && result.meta?.err !== undefined,
      logs: result.meta?.logMessages ?? [],
    };
  }
}
