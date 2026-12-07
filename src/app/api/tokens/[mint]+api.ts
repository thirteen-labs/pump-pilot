import { MarketTokenSchema } from '@/features/market/contracts';
import { getDatabase } from '@/server/database/client';
import { getMarketToken } from '@/server/market/repository';

const mintPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(
  _request: Request,
  { mint }: Record<string, string>,
): Promise<Response> {
  if (!mintPattern.test(mint)) {
    return Response.json(
      { error: { code: 'INVALID_MINT', message: 'The token address is invalid.' } },
      { status: 400 },
    );
  }

  try {
    const token = await getMarketToken(getDatabase().db, mint);
    if (!token) {
      return Response.json(
        { error: { code: 'TOKEN_NOT_FOUND', message: 'The token was not found.' } },
        { status: 404 },
      );
    }
    return Response.json(MarketTokenSchema.parse(token));
  } catch (error) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'market.tokens.get.failed',
      errorName: error instanceof Error ? error.name : 'UnknownError',
    }));
    return Response.json(
      { error: { code: 'MARKET_UNAVAILABLE', message: 'Market data is temporarily unavailable.' } },
      { status: 503 },
    );
  }
}
