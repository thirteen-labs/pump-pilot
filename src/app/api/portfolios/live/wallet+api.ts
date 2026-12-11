import { parseBody, requireSession } from '@/server/auth/http';
import { LiveWalletSetSchema } from '@/features/portfolio/contracts';
import {
  createRequestLiveService,
  liveErrorResponse,
  liveRateLimitResponse,
} from '@/server/live/http';

/**
 * `PUT /api/portfolios/live/wallet` — set the read-only tracked public
 * wallet address and queue its sync (spec 0006 AC-4). The address is a
 * public identifier: ownership is not verified and no signature is
 * ever requested. Repeating the same address joins the active sync.
 */
export async function PUT(request: Request): Promise<Response> {
  const limited = liveRateLimitResponse(request);
  if (limited) return limited;

  const session = await requireSession(request);
  if (!session.ok) return session.response;

  const parsed = await parseBody(request, LiveWalletSetSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await createRequestLiveService().setWallet(
      session.session.userId,
      parsed.data.walletAddress,
    );
    return Response.json(result, { status: 202 });
  } catch (error) {
    return liveErrorResponse(error, 'live.wallet.set.failed');
  }
}
