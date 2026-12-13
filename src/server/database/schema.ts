import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const marketTokens = pgTable(
  'market_tokens',
  {
    mint: text('mint').primaryKey(),
    // Null for rows ingested before bonding-curve capture (migration 0002).
    bondingCurve: text('bonding_curve'),
    name: text('name').notNull(),
    symbol: text('symbol').notNull(),
    creator: text('creator').notNull(),
    // Null until risk capture reads the parsed mint account (migration
    // 0004). With riskCapturedAt set, a null authority means revoked.
    mintAuthority: text('mint_authority'),
    freezeAuthority: text('freeze_authority'),
    supplyAtomic: text('supply_atomic'),
    riskCapturedAt: timestamp('risk_captured_at', { withTimezone: true }),
    // Holder concentration excluding the bonding-curve vault (migration
    // 0006). topHolderShareBps is in basis points of total supply.
    topHolderShareBps: integer('top_holder_share_bps'),
    largestAccountsReturned: integer('largest_accounts_returned'),
    holdersCapturedAt: timestamp('holders_captured_at', { withTimezone: true }),
    metadataUri: text('metadata_uri').notNull(),
    createdAtSeconds: text('created_at_seconds').notNull(),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    firstSeenSlot: bigint('first_seen_slot', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('market_tokens_first_seen_mint_idx').on(
      table.firstSeenAt.desc(),
      table.mint.desc(),
    ),
    check('market_tokens_name_not_empty', sql`length(trim(${table.name})) > 0`),
    check('market_tokens_symbol_not_empty', sql`length(trim(${table.symbol})) > 0`),
  ],
);

export const marketEvents = pgTable(
  'market_events',
  {
    signature: text('signature').notNull(),
    eventIndex: integer('event_index').notNull(),
    mint: text('mint')
      .notNull()
      .references(() => marketTokens.mint),
    slot: bigint('slot', { mode: 'number' }).notNull(),
    eventType: text('event_type').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.signature, table.eventIndex] }),
    index('market_events_mint_slot_idx').on(table.mint, table.slot.desc()),
    check('market_events_event_index_nonnegative', sql`${table.eventIndex} >= 0`),
    check('market_events_type_create', sql`${table.eventType} = 'token.created'`),
  ],
);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const emailVerificationChallenges = pgTable(
  'email_verification_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('email_challenges_user_created_idx').on(table.userId, table.createdAt.desc())],
);

export const passwordResets = pgTable('password_resets', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessTokenHash: text('access_token_hash').notNull().unique(),
    accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }).notNull(),
    refreshTokenHash: text('refresh_token_hash').notNull().unique(),
    previousRefreshTokenHash: text('previous_refresh_token_hash').unique(),
    refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }).notNull(),
    deviceName: text('device_name').notNull().default(''),
    platform: text('platform').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [index('auth_sessions_user_idx').on(table.userId, table.createdAt.desc())],
);

export const portfolios = pgTable(
  'portfolios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mode: text('mode').notNull(),
    walletAddress: text('wallet_address'),
    // Live sync lifecycle (migration 0007, spec 0006). Paper rows keep
    // the defaults and never use them.
    lifecycleState: text('lifecycle_state').notNull().default('active'),
    syncState: text('sync_state').notNull().default('not_started'),
    lastSyncRequestedAt: timestamp('last_sync_requested_at', { withTimezone: true }),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    // Sync cursors: newest signature known processed at last ready
    // completion, and deepest processed signature for resume after an
    // incomplete run. Signatures are public chain identifiers.
    lastHeadSignature: text('last_head_signature'),
    lastResumeCursor: text('last_resume_cursor'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('portfolios_owner_mode_uidx').on(table.ownerUserId, table.mode),
    check('portfolios_mode_paper_live', sql`${table.mode} IN ('paper', 'live')`),
    check(
      'portfolios_paper_has_no_wallet',
      sql`${table.mode} <> 'paper' OR ${table.walletAddress} IS NULL`,
    ),
    check(
      'portfolios_lifecycle_state',
      sql`${table.lifecycleState} IN ('active', 'deleting')`,
    ),
    check(
      'portfolios_sync_state',
      sql`${table.syncState} IN ('not_started', 'queued', 'running', 'ready', 'incomplete', 'failed')`,
    ),
  ],
);

export const paperOrders = pgTable(
  'paper_orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    portfolioId: uuid('portfolio_id')
      .notNull()
      .references(() => portfolios.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    mint: text('mint').notNull(),
    side: text('side').notNull(),
    requestedSolLamports: text('requested_sol_lamports'),
    requestedTokenAtomic: text('requested_token_atomic'),
    tokenQuantityAtomic: text('token_quantity_atomic').notNull(),
    tokenDecimals: integer('token_decimals').notNull(),
    grossSolLamports: text('gross_sol_lamports').notNull(),
    swapFeeLamports: text('swap_fee_lamports').notNull().default('0'),
    spotSolPerToken: text('spot_sol_per_token'),
    virtualSolLamports: text('virtual_sol_lamports'),
    virtualTokenAtomic: text('virtual_token_atomic'),
    bondingCurve: text('bonding_curve'),
    status: text('status').notNull(),
    fingerprint: text('fingerprint').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('paper_orders_portfolio_key_uidx').on(table.portfolioId, table.idempotencyKey),
    index('paper_orders_portfolio_occurred_idx').on(
      table.portfolioId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    check('paper_orders_side_buy_sell', sql`${table.side} IN ('buy', 'sell')`),
    check('paper_orders_filled_only', sql`${table.status} = 'filled'`),
    check(
      'paper_orders_token_decimals_range',
      sql`${table.tokenDecimals} >= 0 AND ${table.tokenDecimals} <= 18`,
    ),
    check(
      'paper_orders_exactly_one_requested_amount',
      sql`(${table.side} = 'buy' AND ${table.requestedSolLamports} IS NOT NULL AND ${table.requestedTokenAtomic} IS NULL)
        OR (${table.side} = 'sell' AND ${table.requestedTokenAtomic} IS NOT NULL AND ${table.requestedSolLamports} IS NULL)`,
    ),
  ],
);

export const portfolioLedgerEntries = pgTable(
  'portfolio_ledger_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    portfolioId: uuid('portfolio_id')
      .notNull()
      .references(() => portfolios.id, { onDelete: 'cascade' }),
    sourceKind: text('source_kind').notNull(),
    sourceKey: text('source_key').notNull(),
    entryIndex: integer('entry_index').notNull(),
    sourceFingerprint: text('source_fingerprint').notNull(),
    activityType: text('activity_type').notNull(),
    normalizedMint: text('normalized_mint').notNull(),
    // Original mint before SOL normalization (live entries; null = the
    // normalized mint itself, which is how paper rows read).
    sourceMint: text('source_mint'),
    tokenDecimals: integer('token_decimals').notNull(),
    quantityDeltaAtomic: text('quantity_delta_atomic').notNull(),
    valueSolLamports: text('value_sol_lamports'),
    swapFeeLamports: text('swap_fee_lamports'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('portfolio_ledger_source_uidx').on(
      table.portfolioId,
      table.sourceKind,
      table.sourceKey,
      table.entryIndex,
    ),
    index('portfolio_ledger_portfolio_occurred_idx').on(
      table.portfolioId,
      table.occurredAt,
      table.sourceKey,
      table.entryIndex,
    ),
    check(
      'portfolio_ledger_source_kind',
      sql`${table.sourceKind} IN ('paper_fill', 'paper_cash', 'live_chain')`,
    ),
    check(
      'portfolio_ledger_activity_type',
      sql`${table.activityType} IN ('buy', 'sell', 'cash_deposit', 'cash_withdrawal', 'transfer_in', 'transfer_out', 'network_fee', 'unknown', 'correction')`,
    ),
    check('portfolio_ledger_entry_index_nonnegative', sql`${table.entryIndex} >= 0`),
    check(
      'portfolio_ledger_quantity_signed',
      sql`${table.quantityDeltaAtomic} ~ '^-?[0-9]+$'`,
    ),
  ],
);

export const trackedWallets = pgTable(
  'tracked_wallets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    walletAddress: text('wallet_address').notNull(),
    label: text('label'),
    syncState: text('sync_state').notNull().default('queued'),
    lastSyncRequestedAt: timestamp('last_sync_requested_at', { withTimezone: true }),
    lastResumeCursor: text('last_resume_cursor'),
    lastResumeBoundary: text('last_resume_boundary'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastHeadSignature: text('last_head_signature'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('tracked_wallets_owner_address_uidx').on(table.ownerUserId, table.walletAddress),
    index('tracked_wallets_owner_idx').on(table.ownerUserId),
    check('tracked_wallets_label_len', sql`${table.label} IS NULL OR length(${table.label}) <= 64`),
    check(
      'tracked_wallets_sync_state',
      sql`${table.syncState} IN ('queued', 'running', 'ready', 'incomplete', 'failed')`,
    ),
  ],
);

export const trackedWalletTrades = pgTable(
  'tracked_wallet_trades',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    trackedWalletId: uuid('tracked_wallet_id')
      .notNull()
      .references(() => trackedWallets.id, { onDelete: 'cascade' }),
    signature: text('signature').notNull(),
    entryIndex: integer('entry_index').notNull(),
    sourceFingerprint: text('source_fingerprint').notNull(),
    normalizedMint: text('normalized_mint').notNull(),
    sourceMint: text('source_mint'),
    tokenDecimals: integer('token_decimals').notNull(),
    quantityDeltaAtomic: text('quantity_delta_atomic').notNull(),
    valueSolLamports: text('value_sol_lamports'),
    swapFeeLamports: text('swap_fee_lamports'),
    basisStatus: text('basis_status').notNull().default('unknown'),
    activityType: text('activity_type').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('tracked_wallet_trades_identity_uidx').on(
      table.trackedWalletId,
      table.signature,
      table.entryIndex,
    ),
    index('tracked_wallet_trades_wallet_occurred_idx').on(
      table.trackedWalletId,
      table.occurredAt.desc(),
    ),
    check('tracked_wallet_trades_entry_index_nonnegative', sql`${table.entryIndex} >= 0`),
    check(
      'tracked_wallet_trades_activity_type',
      sql`${table.activityType} IN ('buy', 'sell', 'transfer_in', 'transfer_out', 'network_fee', 'unknown')`,
    ),
    check(
      'tracked_wallet_trades_basis_status',
      sql`${table.basisStatus} IN ('known', 'partial', 'unknown', 'not_applicable')`,
    ),
    check(
      'tracked_wallet_trades_token_decimals_range',
      sql`${table.tokenDecimals} >= 0 AND ${table.tokenDecimals} <= 18`,
    ),
    check('tracked_wallet_trades_quantity_signed', sql`${table.quantityDeltaAtomic} ~ '^-?[0-9]+$'`),
  ],
);

export const trackedWalletMetrics = pgTable(
  'tracked_wallet_metrics',
  {
    trackedWalletId: uuid('tracked_wallet_id')
      .primaryKey()
      .references(() => trackedWallets.id, { onDelete: 'cascade' }),
    closedTradeCount: integer('closed_trade_count').notNull().default(0),
    totalTradeCount: integer('total_trade_count').notNull().default(0),
    winCount: integer('win_count').notNull().default(0),
    lossCount: integer('loss_count').notNull().default(0),
    realizedKnownLamports: text('realized_known_lamports'),
    basisStatus: text('basis_status').notNull().default('unknown'),
    averageHoldSeconds: integer('average_hold_seconds'),
    firstTradeAt: timestamp('first_trade_at', { withTimezone: true }),
    lastTradeAt: timestamp('last_trade_at', { withTimezone: true }),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }),
    eligible: boolean('eligible').notNull().default(false),
    historyIncomplete: boolean('history_incomplete').notNull().default(false),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'tracked_wallet_metrics_basis_status',
      sql`${table.basisStatus} IN ('known', 'partial', 'unknown')`,
    ),
  ],
);

export const portfolioJobs = pgTable(
  'portfolio_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    portfolioId: uuid('portfolio_id').references(() => portfolios.id, { onDelete: 'cascade' }),
    trackedWalletId: uuid('tracked_wallet_id').references(() => trackedWallets.id, {
      onDelete: 'cascade',
    }),
    jobType: text('job_type').notNull(),
    dedupeKey: text('dedupe_key'),
    status: text('status').notNull().default('queued'),
    attemptCount: integer('attempt_count').notNull().default(0),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    // Sync cursor and target wallet only — never addresses beyond the
    // wallet being synced, transactions, or secrets (spec 0006).
    payload: jsonb('payload'),
    lastErrorCode: text('last_error_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('portfolio_jobs_claim_idx').on(table.status, table.availableAt, table.createdAt),
    check('portfolio_jobs_type_live_sync', sql`${table.jobType} = 'live_sync'`),
    check(
      'portfolio_jobs_status',
      sql`${table.status} IN ('queued', 'running', 'retry_wait', 'completed', 'failed')`,
    ),
    check(
      'portfolio_jobs_exactly_one_subject',
      sql`(${table.portfolioId} IS NOT NULL)::integer + (${table.trackedWalletId} IS NOT NULL)::integer = 1`,
    ),
  ],
);

export const portfolioAuditEvents = pgTable(
  'portfolio_audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    portfolioId: uuid('portfolio_id').references(() => portfolios.id, { onDelete: 'set null' }),
    trackedWalletId: uuid('tracked_wallet_id').references(() => trackedWallets.id, {
      onDelete: 'set null',
    }),
    // Event names only: wallet addresses and transaction details are
    // never stored here (spec 0006 AC-8).
    eventType: text('event_type').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('portfolio_audit_created_idx').on(table.createdAt),
    index('portfolio_audit_owner_created_idx').on(table.ownerUserId, table.createdAt.desc()),
    check(
      'portfolio_audit_events_event_type_check',
      sql`${table.eventType} IN ('wallet_address_set', 'sync_requested', 'portfolio_deleted', 'tracked_wallet.added', 'tracked_wallet.sync_requested', 'tracked_wallet.deleted')`,
    ),
  ],
);

export const workerCheckpoints = pgTable('worker_checkpoints', {
  workerId: text('worker_id').primaryKey(),
  lastSignature: text('last_signature'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const liveOrders = pgTable(
  'live_orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    signature: text('signature').notNull(),
    requestId: text('request_id'),
    status: text('status').notNull().default('submitted'),
    errorMessage: text('error_message'),
    slot: bigint('slot', { mode: 'number' }),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('live_orders_signature_uidx').on(table.signature),
    index('live_orders_owner_created_idx').on(
      table.ownerUserId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index('live_orders_status_idx').on(table.status),
    check('live_orders_provider', sql`${table.provider} IN ('jupiter', 'pump')`),
    check(
      'live_orders_status',
      sql`${table.status} IN ('submitted', 'confirmed', 'failed', 'unknown')`,
    ),
  ],
);
