import { describe, expect, it } from 'vitest';

import {
  PaperAccountSchema,
  PaperCashCreateSchema,
  PaperOrderCreateSchema,
  PaperOrderResultSchema,
} from '../../src/features/portfolio/contracts';

const MINT = 'J7DwJX4EuejbA4SGzCUo4PaSQbpcdH2R53HXMTU9pump';

describe('paper order request contract', () => {
  it('accepts a buy with solLamports and a sell with tokenAtomic', () => {
    expect(
      PaperOrderCreateSchema.safeParse({
        idempotencyKey: 'order-1234abcd',
        mint: MINT,
        side: 'buy',
        solLamports: '1000000000',
      }).success,
    ).toBe(true);
    expect(
      PaperOrderCreateSchema.safeParse({
        idempotencyKey: 'order-1234abcd',
        mint: MINT,
        side: 'sell',
        tokenAtomic: '5000',
      }).success,
    ).toBe(true);
  });

  it('rejects zero, negative, fractional, and over-u64 amounts', () => {
    for (const amount of ['0', '-5', '1.5', '18446744073709551616', '']) {
      expect(
        PaperOrderCreateSchema.safeParse({
          idempotencyKey: 'order-1234abcd',
          mint: MINT,
          side: 'buy',
          solLamports: amount,
        }).success,
      ).toBe(false);
    }
    expect(
      PaperCashCreateSchema.safeParse({
        idempotencyKey: 'cash-1234abcd',
        direction: 'deposit',
        amountLamports: '0',
      }).success,
    ).toBe(false);
  });

  it('rejects bad idempotency keys and mints', () => {
    expect(
      PaperOrderCreateSchema.safeParse({
        idempotencyKey: 'short',
        mint: MINT,
        side: 'buy',
        solLamports: '1',
      }).success,
    ).toBe(false);
    expect(
      PaperOrderCreateSchema.safeParse({
        idempotencyKey: 'order-1234abcd',
        mint: 'not-a-mint-0OIl',
        side: 'buy',
        solLamports: '1',
      }).success,
    ).toBe(false);
  });
});

describe('paper response contracts', () => {
  it('states the zero-fee model in order and account responses', () => {
    const order = PaperOrderResultSchema.parse({
      id: '11111111-1111-4111-8111-111111111111',
      idempotencyKey: 'order-1234abcd',
      mint: MINT,
      side: 'buy',
      status: 'filled',
      tokenQuantityAtomic: '1000',
      tokenDecimals: 6,
      grossSolLamports: '1000000',
      swapFeeLamports: '0',
      feeModel: 'zero-swap-fee-v1',
      spotSolPerToken: '0.000001',
      virtualSolLamports: '2000000000',
      virtualTokenAtomic: '2000000000000',
      bondingCurve: '3T3mJFjMw81YE4JwEQ9TWggDteh6gTQbddFUtbgcsxgc',
      occurredAt: '2026-12-11T10:00:00.000Z',
      createdAt: '2026-12-11T10:00:00.000Z',
      duplicate: false,
    });
    expect(order.swapFeeLamports).toBe('0');

    const account = PaperAccountSchema.parse({
      mode: 'paper',
      cashLamports: '0',
      positions: [],
      swapFeeLamports: '0',
      feeModel: 'zero-swap-fee-v1',
    });
    expect(account.positions).toEqual([]);
  });
});
