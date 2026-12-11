import { and, eq, inArray, max } from 'drizzle-orm';

import {
  DashboardResponseSchema,
  type DashboardActivityPreview,
  type DashboardPositionPreview,
  type DashboardResponse,
} from '../../features/home/contracts';
import type { MarketToken } from '../../features/market/contracts';
import { estimateSolForTokenAtomic, type TokenPrice } from '../../features/market/price';
import { mapWithConcurrency } from '../concurrency';
import type { MarketDatabase } from '../database/client';
import { marketTokens, portfolioLedgerEntries, portfolios } from '../database/schema';
import { getMarketToken } from '../market/repository';
import type { PaperService } from '../paper/service';
import {
  lamportsToSolDecimal,
  sortActivityPreviews,
  sortPositionPreviews,
  sumLamportsOrNull,
  sumRealizedPnlLamports,
} from './derive';

/**
 * Authenticated dashboard projection (spec 0008 AC-9): one read-only
 * aggregate computed from the subject's server paper records. Each
 * section fails independently to `unavailable`; the bot/emergency/
 * strategy section has no source contract yet (#12/#13/#17) and stays
 * unavailable. Positions are valued from the same live bonding-curve
 * spot read the price route uses; an unvalued position keeps its
 * exposure/P&L null rather than a fabricated zero, and the account
 * totals stay null unless every position is valued.
 */

export interface DashboardServiceDeps {
  db: MarketDatabase;
  paper: PaperService;
  readSpotPrice: (token: MarketToken) => Promise<TokenPrice>;
  now?: () => Date;
}

const unavailableSection = { status: 'unavailable', asOf: null, data: null } as const;

function shortMintLabel(mint: string): string {
  return mint.length > 10 ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : mint;
}

export function createDashboardService({ db, paper, readSpotPrice, now = () => new Date() }: DashboardServiceDeps) {
  async function getDashboard(userId: string): Promise<DashboardResponse> {
    const generatedAt = now();
    const readAtIso = generatedAt.toISOString();

    let accountSection: DashboardResponse['account'] = unavailableSection;
    let positionsSection: DashboardResponse['positions'] = unavailableSection;

    try {
      const account = await paper.getAccount(userId);
      const held = account.positions.filter((position) => position.quantityAtomic !== '0');

      // Ledger timestamps drive each section's own `asOf` (spec AC-8):
      // the newest source update represented, never the read time when
      // source rows exist.
      const [portfolio] = await db
        .select({ id: portfolios.id })
        .from(portfolios)
        .where(and(eq(portfolios.ownerUserId, userId), eq(portfolios.mode, 'paper')))
        .limit(1);
      let accountAsOf = readAtIso;
      const latestByMint = new Map<string, Date>();
      if (portfolio) {
        const [latest] = await db
          .select({ occurredAt: max(portfolioLedgerEntries.occurredAt) })
          .from(portfolioLedgerEntries)
          .where(eq(portfolioLedgerEntries.portfolioId, portfolio.id));
        if (latest?.occurredAt) accountAsOf = latest.occurredAt.toISOString();

        if (held.length > 0) {
          const rows = await db
            .select({
              normalizedMint: portfolioLedgerEntries.normalizedMint,
              occurredAt: max(portfolioLedgerEntries.occurredAt),
            })
            .from(portfolioLedgerEntries)
            .where(
              and(
                eq(portfolioLedgerEntries.portfolioId, portfolio.id),
                inArray(
                  portfolioLedgerEntries.normalizedMint,
                  held.map((position) => position.mint),
                ),
              ),
            )
            .groupBy(portfolioLedgerEntries.normalizedMint);
          for (const row of rows) {
            if (row.occurredAt) latestByMint.set(row.normalizedMint, row.occurredAt);
          }
        }
      }

      // Value each held position from its live spot read. A missing token
      // row or an RPC failure leaves that position unvalued (null), it
      // does not fail the whole section.
      const valued = await mapWithConcurrency(held, 4, async (position) => {
        let valueLamports: bigint | null = null;
        let valuationAsOf: string | null = null;
        const token = await getMarketToken(db, position.mint);
        if (token) {
          try {
            const price = await readSpotPrice(token);
            const value = estimateSolForTokenAtomic(price, BigInt(position.quantityAtomic));
            if (price.status === 'fresh' && value !== null) {
              valueLamports = value;
              valuationAsOf = price.observedAt;
            }
          } catch {
            valueLamports = null;
            valuationAsOf = null;
          }
        }
        const preview: DashboardPositionPreview = {
          normalizedMint: position.mint,
          displayLabel: position.symbol || position.name || shortMintLabel(position.mint),
          exposureSol: valueLamports === null ? null : lamportsToSolDecimal(valueLamports),
          unrealizedPnlSol:
            valueLamports === null
              ? null
              : lamportsToSolDecimal(valueLamports - BigInt(position.costBasisLamports)),
          valuationAsOf,
        };
        return { valueLamports, valuationAsOf, preview };
      });
      const valuations = valued.map((entry) => ({
        valueLamports: entry.valueLamports,
        valuationAsOf: entry.valuationAsOf,
      }));
      const previews = valued.map((entry) => entry.preview);

      const exposureTotal = sumLamportsOrNull(valuations.map((v) => v.valueLamports));
      const unrealizedTotal =
        exposureTotal === null
          ? null
          : valuations.reduce<bigint>(
              (total, valuation, index) =>
                total + (valuation.valueLamports ?? 0n) - BigInt(held[index]!.costBasisLamports),
              0n,
            );
      // Realized P&L spans every ledger position, including closed
      // zero-quantity positions; held-only would reset to a fabricated
      // zero once a user sells everything.
      const realizedTotal = sumRealizedPnlLamports(account.positions);

      const sorted = sortPositionPreviews(previews).slice(0, 5);
      const newestLedgerMs = held.reduce<number>(
        (maxMs, position) => Math.max(maxMs, latestByMint.get(position.mint)?.getTime() ?? 0),
        0,
      );
      const newestValuationMs = valuations.reduce<number>((maxMs, valuation) => {
        const valuationMs = valuation.valuationAsOf ? Date.parse(valuation.valuationAsOf) : 0;
        return Number.isFinite(valuationMs) ? Math.max(maxMs, valuationMs) : maxMs;
      }, 0);
      const newestPositionMs = Math.max(newestLedgerMs, newestValuationMs);
      const positionsAsOf =
        held.length === 0 || newestPositionMs === 0
          ? readAtIso
          : new Date(newestPositionMs).toISOString();

      accountSection = {
        status: 'available',
        asOf: accountAsOf,
        data: {
          mode: 'paper',
          balanceSol: lamportsToSolDecimal(BigInt(account.cashLamports)),
          exposureSol: exposureTotal === null ? null : lamportsToSolDecimal(exposureTotal),
          realizedPnlSol: lamportsToSolDecimal(realizedTotal),
          unrealizedPnlSol: unrealizedTotal === null ? null : lamportsToSolDecimal(unrealizedTotal),
          // Daily-loss boundary/timezone belong to the future risk
          // contract (#16); until then the metric stays unavailable.
          dailyLossSol: null,
        },
      };
      positionsSection = {
        status: 'available',
        asOf: positionsAsOf,
        data: { items: sorted },
      };
    } catch {
      accountSection = unavailableSection;
      positionsSection = unavailableSection;
    }

    let activitySection: DashboardResponse['activity'] = unavailableSection;
    try {
      const page = await paper.listOrders(userId, { limit: 10 });
      const mints = [...new Set(page.orders.map((order) => order.mint))];
      const metaByMint = new Map<string, { symbol: string; name: string }>();
      if (mints.length > 0) {
        const rows = await db
          .select({ mint: marketTokens.mint, symbol: marketTokens.symbol, name: marketTokens.name })
          .from(marketTokens)
          .where(inArray(marketTokens.mint, mints));
        for (const row of rows) metaByMint.set(row.mint, { symbol: row.symbol, name: row.name });
      }
      const items: DashboardActivityPreview[] = page.orders.map((order) => {
        const meta = metaByMint.get(order.mint);
        return {
          eventId: `paper_order:${order.id}`,
          eventType: order.side === 'buy' ? 'Paper buy' : 'Paper sell',
          tokenOrStrategyLabel: meta?.symbol || meta?.name || shortMintLabel(order.mint),
          status: 'filled',
          occurredAt: order.occurredAt,
        };
      });
      const sorted = sortActivityPreviews(items);
      activitySection = {
        status: 'available',
        asOf: sorted[0]?.occurredAt ?? readAtIso,
        data: { items: sorted },
      };
    } catch {
      activitySection = unavailableSection;
    }

    return DashboardResponseSchema.parse({
      generatedAt: readAtIso,
      account: accountSection,
      bot: unavailableSection,
      positions: positionsSection,
      activity: activitySection,
    });
  }

  return { getDashboard };
}

export type DashboardService = ReturnType<typeof createDashboardService>;
