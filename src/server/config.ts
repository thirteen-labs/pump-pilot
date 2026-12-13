import { z } from 'zod';

const serverEnvironmentSchema = z.object({
  DATABASE_URL: z.string().url(),
  SOLANA_RPC_HTTP_URL: z.string().url(),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  MARKET_POLL_INTERVAL_MS: z.coerce.number().int().min(1_000).max(60_000).default(5_000),
  // Public origin used to build email links (password reset). Optional in
  // local development, where the dev outbox mailer is used instead.
  AUTH_PUBLIC_BASE_URL: z.string().url().optional(),
  // Local-development mailer only: appends outgoing mail (including
  // one-time codes) to this JSONL file. Never set outside development.
  AUTH_DEV_OUTBOX_PATH: z.string().min(1).optional(),
  // Assisted live trading is disabled until risk policy and emergency stop
  // are implemented. Set to "true" to enable the unsigned-order route.
  LIVE_TRADING_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true'),
  // Emergency stop for live trading. When "true", every live order
  // request is rejected before an unsigned transaction is prepared.
  LIVE_TRADING_EMERGENCY_STOP: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true'),
});

export function readServerConfig(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const result = serverEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const missing = result.error.issues
      .map((issue) => issue.path.join('.'))
      .join(', ');
    throw new Error(`Invalid server configuration: ${missing}`);
  }

  const databaseUrl = new URL(result.data.DATABASE_URL);
  if (databaseUrl.protocol !== 'postgres:' && databaseUrl.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must use the PostgreSQL protocol.');
  }

  const rpcUrl = new URL(result.data.SOLANA_RPC_HTTP_URL);
  if (
    rpcUrl.protocol !== 'https:' &&
    !(rpcUrl.protocol === 'http:' && rpcUrl.hostname === 'localhost')
  ) {
    throw new Error('SOLANA_RPC_HTTP_URL must use HTTPS outside local development.');
  }

  return result.data;
}
