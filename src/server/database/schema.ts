import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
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

export const workerCheckpoints = pgTable('worker_checkpoints', {
  workerId: text('worker_id').primaryKey(),
  lastSignature: text('last_signature'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
