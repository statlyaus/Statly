import type { Prisma } from '@prisma/client';

import { queueTradeOutcome } from '@/server/notifications/fantasyEmailEvents';

import { writeTradeNotices } from './moveNotices';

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
  await closePendingTrades(tx, {
    ...input,
    where: {
      ...(input.excludeThreadId ? { id: { not: input.excludeThreadId } } : {}),
      currentOffer: { players: { some: { playerId: { in: [...input.playerIds] } } } },
    },
    status: 'INVALIDATED',
  });
}

/** Invalidates every pending trade of the season with this team on either side, because it has left. */
export async function invalidatePendingTradesForMember(
  tx: Transaction,
  input: { leagueId: string; seasonId: string; memberId: string; now: Date }
): Promise<void> {
  await closePendingTrades(tx, {
    ...input,
    where: { OR: [{ memberOneId: input.memberId }, { memberTwoId: input.memberId }] },
    status: 'INVALIDATED',
    reasonCode: 'PARTICIPANT_INACTIVE',
  });
}

/** Expires every pending trade of a season that has ended. Returns how many it closed. */
export async function expirePendingTradesForSeason(
  tx: Transaction,
  input: { leagueId: string; seasonId: string; now: Date }
): Promise<number> {
  return closePendingTrades(tx, {
    ...input,
    where: {},
    status: 'EXPIRED',
    reasonCode: 'SEASON_ENDED',
  });
}

/** Ends the matching pending trades of one season: thread, current offer, event and outbox row. */
async function closePendingTrades(
  tx: Transaction,
  input: {
    leagueId: string;
    seasonId: string;
    where: Prisma.LeagueTradeThreadWhereInput;
    status: 'INVALIDATED' | 'EXPIRED';
    reasonCode: string;
    now: Date;
  }
): Promise<number> {
  const { leagueId, now, status } = input;
  const conflicts = await tx.leagueTradeThread.findMany({
    where: {
      ...input.where,
      leagueId,
      seasonId: input.seasonId,
      status: { in: [...activeTradeStatuses] },
    },
    select: { id: true, currentOfferId: true, status: true, version: true },
  });
  if (!conflicts.length) return 0;

  await tx.leagueTradeThread.updateMany({
    where: { id: { in: conflicts.map((conflict) => conflict.id) } },
    data: {
      status,
      resolvedAt: now,
      reviewEndsAt: null,
      version: { increment: 1 },
    },
  });
  await tx.leagueTradeOffer.updateMany({
    where: { id: { in: conflicts.flatMap((conflict) => conflict.currentOfferId ?? []) } },
    data: { status, resolvedAt: now, version: { increment: 1 } },
  });
  const events = await tx.leagueTradeEvent.createManyAndReturn({
    data: conflicts.map((conflict) => ({
      threadId: conflict.id,
      offerId: conflict.currentOfferId,
      eventType: status,
      previousStatus: conflict.status,
      nextStatus: status,
      reasonCode: input.reasonCode,
    })),
    select: { id: true },
  });
  await writeTradeNotices(
    tx,
    events.map((event) => event.id)
  );
  // A season that ends closes every offer at once, which is no news to anyone.
  if (input.reasonCode !== 'SEASON_ENDED') {
    for (const { id, version } of conflicts) {
      await queueTradeOutcome(tx, { leagueId, tradeId: id, status, version: version + 1 });
    }
  }
  // Same outbox row a trade event writes, so clients and notifications hear about the invalidation.
  await tx.leagueTradeOutboxEvent.createMany({
    data: conflicts.map((conflict) => ({
      leagueId,
      seasonId: input.seasonId,
      threadId: conflict.id,
      offerId: conflict.currentOfferId,
      eventType: `trade:${status.toLowerCase()}`,
      payloadJson: {
        threadId: conflict.id,
        offerId: conflict.currentOfferId,
        status,
      },
    })),
  });
  return conflicts.length;
}
