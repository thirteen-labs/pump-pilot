import { z } from 'zod';
import { MarketTokenPageSchema } from '@/features/market/contracts';
import { getDatabase } from '@/server/database/client';
import {
  countMarketTokensByCreator,
  listMarketTokens,
  listMarketTokensByCreator,
  type TokenCursor,
} from '@/server/market/repository';

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(256).optional(),
  creator: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).optional(),
});

function decodeCursor(cursor: string): TokenCursor | null {
  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
    const value = JSON.parse(decoded) as { firstSeenAt?: unknown; mint?: unknown };
    if (typeof value.firstSeenAt !== 'string' || typeof value.mint !== 'string') {
      return null;
    }
    const firstSeenAt = new Date(value.firstSeenAt);
    if (!Number.isFinite(firstSeenAt.getTime()) || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.mint)) {
      return null;
    }
    return { firstSeenAt, mint: value.mint };
  } catch {
    return null;
  }
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const parsedQuery = querySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    cursor: url.searchParams.get('cursor') ?? undefined,
    creator: url.searchParams.get('creator') ?? undefined,
  });

  if (!parsedQuery.success) {
    return Response.json(
      { error: { code: 'INVALID_QUERY', message: 'The token list query is invalid.' } },
      { status: 400 },
    );
  }

  const cursor = parsedQuery.data.cursor
    ? decodeCursor(parsedQuery.data.cursor)
    : undefined;
  if (parsedQuery.data.cursor && !cursor) {
    return Response.json(
      { error: { code: 'INVALID_CURSOR', message: 'The token page cursor is invalid.' } },
      { status: 400 },
    );
  }

  try {
    if (parsedQuery.data.creator) {
      const db = getDatabase().db;
      const [creatorTokens, totalCount] = await Promise.all([
        listMarketTokensByCreator(db, parsedQuery.data.creator, parsedQuery.data.limit),
        countMarketTokensByCreator(db, parsedQuery.data.creator),
      ]);
      return Response.json(
        MarketTokenPageSchema.parse({ tokens: creatorTokens, nextCursor: null, totalCount }),
      );
    }

    const result = await listMarketTokens(
      getDatabase().db,
      parsedQuery.data.limit,
      cursor ?? undefined,
    );
    // An empty page requested with a cursor means the cursor no longer points
    // at a row. Report it so the client can recover instead of stalling.
    if (cursor && result.tokens.length === 0) {
      return Response.json(
        { error: { code: 'INVALID_CURSOR', message: 'The token page cursor is invalid.' } },
        { status: 400 },
      );
    }
    const lastToken = result.tokens.at(-1);
    const nextCursor = result.hasMore && lastToken
      ? Buffer.from(JSON.stringify({
          firstSeenAt: lastToken.firstSeenAt,
          mint: lastToken.mint,
        })).toString('base64url')
      : null;
    const body = MarketTokenPageSchema.parse({
      tokens: result.tokens,
      nextCursor,
    });
    return Response.json(body);
  } catch (error) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'market.tokens.list.failed',
      errorName: error instanceof Error ? error.name : 'UnknownError',
    }));
    return Response.json(
      { error: { code: 'MARKET_UNAVAILABLE', message: 'Market data is temporarily unavailable.' } },
      { status: 503 },
    );
  }
}
