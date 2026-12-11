import { z } from 'zod';
import { PUMP_PROGRAM_ADDRESS } from './pump-program';
import {
  bondingCurveVaultAddresses,
  parseHolderConcentration,
  parseTokenRiskData,
  type HolderConcentrationData,
  type LargestTokenAccount,
  type TokenRiskData,
} from './risk-capture';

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
    readonly status: number | null = null,
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = 'SolanaRpcError';
  }
}

function parseRetryAfterMs(response: Response): number | null {
  const value = response.headers.get('Retry-After');
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds * 1000));
  const dateMs = Date.parse(value);
  return Number.isNaN(dateMs) ? null : Math.max(0, dateMs - Date.now());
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
        response.status,
        parseRetryAfterMs(response),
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
        `Solana RPC ${method} failed with code ${parsedEnvelope.data.error.code}: ${parsedEnvelope.data.error.message}`,
      );
    }

    const parsedResult = resultSchema.safeParse(parsedEnvelope.data.result);
    if (!parsedResult.success) {
      throw new SolanaRpcError(method, null, `Solana RPC ${method} returned invalid data.`);
    }
    return parsedResult.data;
  }

  /**
   * Raw account data (base64) plus owner, or null when the account does
   * not exist. Used to read Pump.fun bonding-curve reserves.
   */
  async getAccountInfoBase64(
    address: string,
  ): Promise<{ owner: string; dataBase64: string } | null> {
    const result = await this.request(
      'getAccountInfo',
      [address, { commitment: 'confirmed', encoding: 'base64' }],
      z.object({
        value: z.object({
          owner: z.string().min(1),
          data: z.tuple([z.string(), z.literal('base64')]),
        }).nullable(),
      }),
    );
    if (!result.value) return null;
    return { owner: result.value.owner, dataBase64: result.value.data[0] };
  }

  /** Mint decimals from the parsed SPL mint account, or null when unreadable. */
  async getMintDecimals(mint: string): Promise<number | null> {
    const result = await this.request(
      'getAccountInfo',
      [mint, { commitment: 'confirmed', encoding: 'jsonParsed' }],
      z.object({
        value: z.object({
          data: z.object({
            parsed: z.object({
              info: z.object({ decimals: z.number().int().min(0).max(18) }),
            }),
          }),
        }).nullable(),
      }),
    );
    return result.value?.data.parsed.info.decimals ?? null;
  }

  /**
   * Authority and supply facts from the parsed SPL mint account (spec
   * 0019), or null when the account is missing or unreadable.
   */
  async getTokenRiskData(mint: string): Promise<TokenRiskData | null> {
    const result = await this.request(
      'getAccountInfo',
      [mint, { commitment: 'confirmed', encoding: 'jsonParsed' }],
      z.object({
        value: z.object({
          data: z.object({
            parsed: z.object({ info: z.unknown() }),
          }),
        }).nullable(),
      }),
    );
    if (!result.value) return null;
    return parseTokenRiskData(result.value.data.parsed.info);
  }

  /**
   * The twenty largest token accounts for a mint (Solana RPC cap), or
   * null when the response is unreadable. Amounts are atomic strings.
   */
  async getTokenLargestAccounts(mint: string): Promise<LargestTokenAccount[] | null> {
    const result = await this.request(
      'getTokenLargestAccounts',
      [mint, { commitment: 'confirmed' }],
      z.object({
        value: z.array(
          z.object({
            address: z.string().min(32).max(44),
            amount: z.string().regex(/^\d+$/),
          }),
        ),
      }),
    );
    return result.value.map((entry) => ({
      address: entry.address,
      amountAtomic: entry.amount,
    }));
  }

  /**
   * Holder concentration excluding the bonding-curve vault (spec 0019
   * follow-up, vault derivation verified on chain). Null when the mint
   * has no recorded bonding curve or the accounts cannot be read.
   * Throws on RPC transport failures so callers can log and continue.
   */
  async getHolderConcentration(
    mint: string,
    bondingCurve: string | null,
    supplyAtomic: string,
  ): Promise<HolderConcentrationData | null> {
    if (!bondingCurve) return null;
    const accounts = await this.getTokenLargestAccounts(mint);
    if (!accounts) return null;
    return parseHolderConcentration(
      accounts,
      bondingCurveVaultAddresses(bondingCurve, mint),
      supplyAtomic,
    );
  }

  async getHealth(): Promise<boolean> {
    const result = await this.request('getHealth', [], z.literal('ok'));
    return result === 'ok';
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
          // Version 1 transactions are rejected with RPC code -32015 when
          // the client caps support at version 0.
          maxSupportedTransactionVersion: 1,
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
