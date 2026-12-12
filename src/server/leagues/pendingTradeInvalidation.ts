import type { Prisma } from '@prisma/client';

// No `server-only` import: the waiver run imports this, and the browser-test fixtures load the
// waiver run outside Next.

type Transaction = Prisma.TransactionClient;

const activeTradeStatuses = ['OPEN', 'PENDING_ADMIN_REVIEW', 'PENDING_VETO_REVIEW'] as const;

/**
 * Invalidates every pending trade in the league's season whose current offer includes one of the
 * players. Scoped to the season (NFR-4) so an old season's thread is never touched.
 */
export async function invalidatePendingTradesForPlayers(
  tx: Transaction,
  input: {
    leagueId: string;
    seasonId: string;
    playerIds: readonly string[];
    reasonCode: string;
    excludeThreadId?: string;
    now: Date;
  }
): Promise<void> {
  const { leagueId, now } = input;
  const conflicts = await tx.leagueTradeThread.findMany({
    where: {
      ...(input.excludeThreadId ? { id: { not: input.excludeThreadId } } : {}),
      leagueId,
      seasonId: input.seasonId,
      status: { in: [...activeTradeStatuses] },
      currentOffer: { players: { some: { playerId: { in: [...input.playerIds] } } } },
    },
    select: { id: true, currentOfferId: true, status: true },
  });
  if (!conflicts.length) return;

  await tx.leagueTradeThread.updateMany({
    where: { id: { in: conflicts.map((conflict) => conflict.id) } },
    data: {
      status: 'INVALIDATED',
      resolvedAt: now,
      reviewEndsAt: null,
      version: { increment: 1 },
    },
  });
  await tx.leagueTradeOffer.updateMany({
    where: { id: { in: conflicts.flatMap((conflict) => conflict.currentOfferId ?? []) } },
    data: { status: 'INVALIDATED', resolvedAt: now, version: { increment: 1 } },
  });
  await tx.leagueTradeEvent.createMany({
    data: conflicts.map((conflict) => ({
      threadId: conflict.id,
      offerId: conflict.currentOfferId,
      eventType: 'INVALIDATED',
      previousStatus: conflict.status,
      nextStatus: 'INVALIDATED',
      reasonCode: input.reasonCode,
    })),
  });
  // Same outbox row a trade event writes, so clients and notifications hear about the invalidation.
  await tx.leagueTradeOutboxEvent.createMany({
    data: conflicts.map((conflict) => ({
      leagueId,
      seasonId: input.seasonId,
      threadId: conflict.id,
      offerId: conflict.currentOfferId,
      eventType: 'trade:invalidated',
      payloadJson: {
        threadId: conflict.id,
        offerId: conflict.currentOfferId,
        status: 'INVALIDATED',
      },
    })),
  });
}
