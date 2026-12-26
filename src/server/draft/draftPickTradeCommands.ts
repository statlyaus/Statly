import type { Prisma } from '@prisma/client';

import {
  applyDraftPickSwap,
  getDraftTotalRounds,
  type DraftPickCoordinateKey,
  type DraftPickOwnershipEntry,
} from '@/lib/draftPickOwnership';
import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import { prisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { calculateDraftCapacity } from '@/server/draft/domain/draftCapacity';
import { isActivePrismaMembership, leagueManagerUserIds } from '@/server/leagues/activeMembership';
import { DRAFT_STARTED_SELECT, hasDraftStarted } from '@/server/leagues/draftStarted';
import { splitDraftingMembers } from '@/server/leagues/leagueFormat';
import { INTERACTIVE_LEAGUE_LOCK, lockLeagueRowOrBusy } from '@/server/leagues/leagueRowLock';

export type DraftPickTradeErrorCode =
  'FORBIDDEN' | 'NOT_FOUND' | 'DRAFT_CHANGED' | 'DRAFT_STARTED' | 'INVALID_SWAP';

export class DraftPickTradeError extends Error {
  constructor(
    public readonly code: DraftPickTradeErrorCode,
    message: string,
    public readonly status: 400 | 403 | 404 | 409
  ) {
    super(message);
    this.name = 'DraftPickTradeError';
  }
}

export interface SavedDraftPickTrades {
  pickOwnerships: DraftPickOwnershipEntry[];
  totalRounds: number;
}

async function loadDraftForPickTrades(tx: Prisma.TransactionClient, leagueId: string) {
  const league = await tx.league.findUnique({
    where: { id: leagueId },
    select: {
      ownerId: true,
      settings: {
        select: {
          positionLimitsJson: true,
          leagueFormat: true,
          bloodsuckerMemberId: true,
        },
      },
      members: {
        select: {
          id: true,
          userId: true,
          isActive: true,
          status: true,
          isCoCommissioner: true,
        },
      },
      drafts: {
        ...ACTIVE_SEASON_DRAFT,
        select: {
          ...DRAFT_STARTED_SELECT,
          id: true,
          seasonId: true,
          totalPicks: true,
          orders: {
            orderBy: { slot: 'asc' },
            select: { slot: true, memberId: true },
          },
          pickOwnerships: {
            orderBy: [{ round: 'asc' }, { originalSlot: 'asc' }],
            select: { round: true, originalSlot: true, ownerMemberId: true },
          },
        },
      },
    },
  });

  if (!league) return null;
  return {
    league,
    draft: activeSeasonDraftOf(league),
  };
}

/**
 * Computes the current round count for a SCHEDULED draft using live capacity (the same rule
 * `startDraft` applies), so teams joining or leaving before draft start never leave `totalRounds`
 * stale relative to `Draft.totalPicks`.
 */
async function resolveScheduledDraftTotalRounds(
  tx: Prisma.TransactionClient,
  loaded: NonNullable<Awaited<ReturnType<typeof loadDraftForPickTrades>>>,
  draft: NonNullable<NonNullable<Awaited<ReturnType<typeof loadDraftForPickTrades>>>['draft']>
): Promise<number> {
  if (!loaded.league.settings) {
    return getDraftTotalRounds(draft.totalPicks, draft.orders.length);
  }
  const activeMembers = loaded.league.members.filter(isActivePrismaMembership);
  const { bloodsucker } = splitDraftingMembers(activeMembers, loaded.league.settings);
  const activePlayerCount = await tx.player.count({ where: { active: true } });
  const { totalPicks } = calculateDraftCapacity({
    teamCount: draft.orders.length,
    reservedTeamCount: bloodsucker ? 1 : 0,
    positionLimits: normalizeDraftPositionLimits(loaded.league.settings.positionLimitsJson),
    activePlayerCount,
    existingPickCount: 0,
  });
  return getDraftTotalRounds(totalPicks, draft.orders.length);
}

function assertCommissionerAndScheduledDraft(
  loaded: Awaited<ReturnType<typeof loadDraftForPickTrades>>,
  userId: string,
  draftId: string
) {
  if (!loaded) {
    throw new DraftPickTradeError('NOT_FOUND', 'League not found.', 404);
  }
  const { league, draft } = loaded;
  if (!leagueManagerUserIds(league).includes(userId)) {
    throw new DraftPickTradeError(
      'FORBIDDEN',
      'Only the commissioner can trade pre-draft picks.',
      403
    );
  }
  if (draft?.id !== draftId) {
    throw new DraftPickTradeError(
      'DRAFT_CHANGED',
      "This is no longer the league's current draft. Refresh the page.",
      409
    );
  }
  if (hasDraftStarted(draft)) {
    throw new DraftPickTradeError(
      'DRAFT_STARTED',
      "The draft has started, so picks can't be traded.",
      409
    );
  }

  const actorMemberId = league.members.find((member) => member.userId === userId)?.id ?? null;
  return { league, draft, actorMemberId };
}

/**
 * `POST /api/leagues/[id]/draft/pick-trades`: commissioner records an equal-count pre-draft pick
 * swap between two drafting teams while the draft is still SCHEDULED.
 */
export async function swapDraftPicks(input: {
  leagueId: string;
  userId: string;
  draftId: string;
  fromMemberId: string;
  toMemberId: string;
  fromPicks: ReadonlyArray<DraftPickCoordinateKey>;
  toPicks: ReadonlyArray<DraftPickCoordinateKey>;
}): Promise<SavedDraftPickTrades> {
  return prisma.$transaction(async (tx) => {
    await lockLeagueRowOrBusy(tx, input.leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
    const loaded = await loadDraftForPickTrades(tx, input.leagueId);
    const { draft, actorMemberId } = assertCommissionerAndScheduledDraft(
      loaded,
      input.userId,
      input.draftId
    );

    const totalRounds = await resolveScheduledDraftTotalRounds(tx, loaded!, draft);
    const swapResult = applyDraftPickSwap({
      order: draft.orders,
      totalRounds,
      currentOwnerships: draft.pickOwnerships,
      fromMemberId: input.fromMemberId,
      toMemberId: input.toMemberId,
      fromPicks: input.fromPicks,
      toPicks: input.toPicks,
    });

    if (!swapResult.ok) {
      throw new DraftPickTradeError('INVALID_SWAP', swapResult.error, 400);
    }

    await tx.draftPickOwnership.deleteMany({ where: { draftId: draft.id } });
    if (swapResult.ownerships.length > 0) {
      await tx.draftPickOwnership.createMany({
        data: swapResult.ownerships.map((entry) => ({
          draftId: draft.id,
          round: entry.round,
          originalSlot: entry.originalSlot,
          ownerMemberId: entry.ownerMemberId,
        })),
      });
    }

    await tx.draft.update({
      where: { id: draft.id },
      data: { schedulingVersion: { increment: 1 } },
    });

    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId: input.leagueId,
        actorMemberId,
        eventType: 'LEAGUE_FORMAT_CHANGED',
        payloadJson: {
          reason: 'DRAFT_PICKS_TRADED',
          seasonId: draft.seasonId,
          draftId: draft.id,
          fromMemberId: input.fromMemberId,
          toMemberId: input.toMemberId,
          fromPicks: input.fromPicks.map((pick) => ({
            round: pick.round,
            originalSlot: pick.originalSlot,
          })),
          toPicks: input.toPicks.map((pick) => ({
            round: pick.round,
            originalSlot: pick.originalSlot,
          })),
          ownershipCount: swapResult.ownerships.length,
        },
      },
    });

    return {
      pickOwnerships: swapResult.ownerships,
      totalRounds,
    };
  }, INTERACTIVE_LEAGUE_LOCK.transaction);
}

/**
 * `DELETE /api/leagues/[id]/draft/pick-trades`: commissioner clears all pre-draft pick swaps for a
 * SCHEDULED draft so every team returns to its original draft-order slots.
 */
export async function resetDraftPickTrades(input: {
  leagueId: string;
  userId: string;
  draftId: string;
}): Promise<SavedDraftPickTrades> {
  return prisma.$transaction(async (tx) => {
    await lockLeagueRowOrBusy(tx, input.leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
    const loaded = await loadDraftForPickTrades(tx, input.leagueId);
    const { draft, actorMemberId } = assertCommissionerAndScheduledDraft(
      loaded,
      input.userId,
      input.draftId
    );

    const totalRounds = await resolveScheduledDraftTotalRounds(tx, loaded!, draft);
    await tx.draftPickOwnership.deleteMany({ where: { draftId: draft.id } });
    await tx.draft.update({
      where: { id: draft.id },
      data: { schedulingVersion: { increment: 1 } },
    });

    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId: input.leagueId,
        actorMemberId,
        eventType: 'LEAGUE_FORMAT_CHANGED',
        payloadJson: {
          reason: 'DRAFT_PICKS_RESET',
          seasonId: draft.seasonId,
          draftId: draft.id,
          clearedCount: draft.pickOwnerships.length,
        },
      },
    });

    return {
      pickOwnerships: [],
      totalRounds,
    };
  }, INTERACTIVE_LEAGUE_LOCK.transaction);
}
