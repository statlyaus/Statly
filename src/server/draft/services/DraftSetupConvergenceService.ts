import {
  DraftDirection,
  DraftStatus,
  PickOrder,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';

import { getDraftTotalRounds } from '@/lib/draftPickOwnership';
import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import { logger } from '@/lib/logger';
import { prisma as defaultPrisma } from '@/lib/prisma';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { calculateDraftCapacity } from '@/server/draft/domain/draftCapacity';
import { placeNewDrafters, shuffleDrafters } from '@/server/draft/domain/draftOrderPlacement';
import { clearDraftPickSwaps, writeDraftOrder } from '@/server/draft/draftOrderWriter';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { activeSeasonIdOf } from '@/server/leagues/activeSeason';
import { splitDraftingMembers } from '@/server/leagues/leagueFormat';
import { INTERACTIVE_LEAGUE_LOCK, lockLeagueRowOrBusy } from '@/server/leagues/leagueRowLock';
import type { DraftOperationalReadiness } from '@/types/draftReadiness';

import { getLeagueDraftOperationalReadiness } from './DraftReadinessService';

type ConvergenceClient = PrismaClient;

// Explicit draft slots set the order, unless an earlier member already holds one. Members without a
// slot take the lowest slot nobody holds. writeDraftOrder then numbers the order 1..n.
function assignDraftSlots(draftSlots: Array<number | null>): number[] {
  const used = new Set<number>();
  const explicit = draftSlots.map((slot) => {
    if (slot === null || used.has(slot)) return null;
    used.add(slot);
    return slot;
  });
  let next = 1;
  return explicit.map((slot) => {
    if (slot !== null) return slot;
    while (used.has(next)) next += 1;
    used.add(next);
    return next;
  });
}
export type DraftSetupRecommendedAction = 'AWAIT_EXPLICIT_START' | 'NONE';

export type DraftSetupConvergenceResult = DraftOperationalReadiness & {
  recommendedAction: DraftSetupRecommendedAction;
};

export interface DraftSetupConvergenceInput {
  prismaClient?: ConvergenceClient;
  leagueId: string;
  now?: Date;
}

async function ensureDraftRoomExists(
  client: Pick<ConvergenceClient, '$transaction'>,
  leagueId: string
) {
  return client.$transaction(async (tx: Prisma.TransactionClient) => {
    // The lock a draft start, a join and a leave take: the status and members read below stay true
    // until this commits, so a draft that has started never has its order rewritten.
    await lockLeagueRowOrBusy(tx, leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
    const league = await tx.league.findUnique({
      where: { id: leagueId },
      include: {
        settings: true,
        members: {
          where: { isActive: true },
          orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
        },
        drafts: { ...ACTIVE_SEASON_DRAFT, include: { orders: true, picks: true } },
      },
    });

    if (!league?.settings) {
      return null;
    }

    // A member is in the draft only if its membership is active, not just its isActive flag.
    const active = league.members.filter(isActivePrismaMembership);
    const slots = assignDraftSlots(active.map((member) => member.draftSlot));
    const members = active
      .map((member, index) => ({ member, slot: slots[index] }))
      .sort((left, right) => left.slot - right.slot)
      .map(({ member }) => member);
    // BR-09, BR-10: the Bloodsucker never drafts, but its roster is filled from the pool afterwards.
    const { drafters, bloodsucker } = splitDraftingMembers(members, league.settings);
    const writeOrder = (draftId: string, order: typeof drafters) =>
      writeDraftOrder(tx, {
        draftId,
        members: bloodsucker ? [...order, bloodsucker] : order,
        settings: league.settings,
      });
    const existingDraft = activeSeasonDraftOf(league);
    const activePlayerCount = await tx.player.count({ where: { active: true } });
    const capacity = calculateDraftCapacity({
      teamCount: drafters.length,
      reservedTeamCount: bloodsucker ? 1 : 0,
      positionLimits: normalizeDraftPositionLimits(league.settings.positionLimitsJson),
      activePlayerCount,
      existingPickCount: existingDraft?.picks.length ?? 0,
      currentPick: existingDraft?.currentPick,
    });
    const rosterSpots = capacity.rosterSpotsPerTeam;
    const totalPicks = capacity.totalPicks;

    if (existingDraft) {
      const orderMemberIds = new Set(existingDraft.orders.map((order) => order.memberId));
      const orderIsCurrent =
        existingDraft.orders.length === drafters.length &&
        drafters.every((member) => orderMemberIds.has(member.id));
      if (orderIsCurrent) {
        // Only a draft that has not started takes a new total; startDraft fixes it at the start. A
        // started draft keeps its own, or a shrunken pool could drop it below the current pick and
        // the draft would never complete. The status is fenced in the write as well as checked here.
        if (
          existingDraft.status === DraftStatus.SCHEDULED &&
          existingDraft.totalPicks !== totalPicks
        ) {
          await tx.draft.updateMany({
            where: { id: existingDraft.id, status: DraftStatus.SCHEDULED },
            data: { totalPicks },
          });
          // If roster size shrank below any swapped round, clear swaps so every team keeps equal picks.
          if (tx.draftPickOwnership?.findFirst) {
            const newTotalRounds = getDraftTotalRounds(totalPicks, drafters.length);
            const outOfRangeSwap = await tx.draftPickOwnership.findFirst({
              where: { draftId: existingDraft.id, round: { gt: newTotalRounds } },
              select: { id: true },
            });
            if (outOfRangeSwap) {
              await clearDraftPickSwaps(tx, existingDraft.id, 'fewer-rounds');
            }
          }
        }

        return existingDraft.id;
      }

      // Once a draft has started or finished, its order is part of the record: never rewrite it.
      if (existingDraft.status !== DraftStatus.SCHEDULED) {
        return existingDraft.id;
      }

      // Teams already in the order keep their places; only the missing ones are placed.
      const drafterById = new Map(drafters.map((member) => [member.id, member]));
      const placed = [...existingDraft.orders]
        .sort((left, right) => left.slot - right.slot)
        .flatMap((order) => drafterById.get(order.memberId) ?? []);
      await writeOrder(
        existingDraft.id,
        placeNewDrafters(
          placed,
          drafters.filter((member) => !orderMemberIds.has(member.id)),
          league.settings.pickOrder
        )
      );

      await tx.draft.update({
        where: { id: existingDraft.id },
        data: { totalPicks },
      });

      return existingDraft.id;
    }

    if (drafters.length < 2 || rosterSpots <= 0) {
      return null;
    }

    const draft = await tx.draft.create({
      data: {
        leagueId: league.id,
        seasonId: activeSeasonIdOf(league),
        status: DraftStatus.SCHEDULED,
        lobbyStatus: 'COUNTDOWN',
        lobbyOpenAt: new Date(),
        currentPick: 1,
        totalPicks,
        round: 1,
        direction: DraftDirection.FORWARD,
      },
    });

    await writeOrder(
      draft.id,
      league.settings.pickOrder === PickOrder.RANDOM ? shuffleDrafters(drafters) : drafters
    );

    return draft.id;
  }, INTERACTIVE_LEAGUE_LOCK.transaction);
}

export async function ensureLeagueDraftSetupConverged(
  input: DraftSetupConvergenceInput
): Promise<DraftSetupConvergenceResult> {
  const client = input.prismaClient ?? defaultPrisma;

  await ensureDraftRoomExists(client, input.leagueId);

  const readiness = await getLeagueDraftOperationalReadiness(client, {
    leagueId: input.leagueId,
    now: input.now,
  });

  return {
    ...readiness,
    recommendedAction: readiness.lifecycle.canStartClock ? 'AWAIT_EXPLICIT_START' : 'NONE',
  };
}

/**
 * After a manager joins: makes the draft for a league whose start time was saved before it had two
 * drafters, when setup convergence could not. The League row lock serialises simultaneous joins, so
 * the second finds the first one's draft and keeps its order.
 *
 * A start time that has passed makes no draft. The worker starts any SCHEDULED draft for
 * SCHEDULED_DRAFT_LATE_START_WINDOW_MS after its start time, so the join that filled the league would
 * start it with no warning; the commissioner sets a new time instead, and that save makes the draft.
 *
 * Never throws: the join is already saved, and the next join or settings save converges again. The
 * start job needs no sync here, because the worker's start pass queues one from Prisma.
 */
export async function convergeDraftSetupAfterJoin(input: {
  client: Pick<ConvergenceClient, '$transaction'>;
  leagueId: string;
  startAt: Date | null;
  now?: Date;
}): Promise<void> {
  const { client, leagueId, startAt } = input;
  if (!startAt || startAt.getTime() <= (input.now ?? new Date()).getTime()) return;
  try {
    await ensureDraftRoomExists(client, leagueId);
  } catch (error) {
    logger.error('Failed to set up the draft after a join', error, { leagueId });
  }
}
