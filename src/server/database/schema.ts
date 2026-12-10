import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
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

export const workerCheckpoints = pgTable('worker_checkpoints', {
  workerId: text('worker_id').primaryKey(),
  lastSignature: text('last_signature'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
