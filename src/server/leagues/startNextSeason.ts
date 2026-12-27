import type { Prisma } from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { isPrismaUniqueViolation } from '@/lib/prismaErrors';
import { normalizeFantasyCategoryKeys } from '@/types/fantasyCategories';

import { isActivePrismaMembership } from './activeMembership';
import { DEFAULT_COMPETITION_RULES, normalizeCompetitionRules } from './competitionRules';
import { buildLeagueFormatAudit, normalizeLeagueFormat } from './leagueFormat';
import { INTERACTIVE_LEAGUE_LOCK, lockLeagueRowOrBusy } from './leagueRowLock';
import { expirePendingTradesForSeason } from './pendingTradeInvalidation';
import {
  loadSeasonRolloverState,
  seasonRolloverLeagueSelect,
  type SeasonRolloverBlock,
} from './seasonRollover';
import { buildSeasonResult } from './seasonResult';
import { leagueSeasonData } from './seasonYear';
import { closeSeasonReports } from './social/socialReportState';
import { publishLeagueSystemMessage, publishSeasonStarted } from './social/socialSystemEvents';

/** Social message event type for a rollover, in the new season's Activity channel. */
export const SEASON_STARTED_EVENT_TYPE = 'SEASON_STARTED';

/** `LeagueBite.cancelledBy`, trade event reason, report note: the season ended with it still open. */
const SEASON_ENDED = 'SEASON_ENDED';

export type StartNextSeasonErrorCode =
  | 'NOT_FOUND'
  | 'OWNER_REQUIRED'
  | 'SEASON_ALREADY_STARTED'
  | 'SEASON_YEAR_TAKEN'
  | SeasonRolloverBlock['code'];

export class StartNextSeasonError extends Error {
  constructor(
    readonly code: StartNextSeasonErrorCode,
    message: string,
    readonly status: 403 | 404 | 409
  ) {
    super(message);
    this.name = 'StartNextSeasonError';
  }
}

export interface StartNextSeasonInput {
  leagueId: string;
  userId: string;
  /** The season the owner was looking at. A repeat call names a season that is no longer active. */
  fromSeasonId: string;
  now?: Date;
}

export interface StartedSeason {
  seasonId: string;
  year: number;
}

const leagueSelect = {
  ...seasonRolloverLeagueSelect,
  ownerId: true,
  settingsId: true,
  categoriesJson: true,
  settings: {
    select: {
      competitionStatus: true,
      competitionRulesVersion: true,
      competitionRulesJson: true,
      leagueFormat: true,
      bloodsuckerMemberId: true,
      scoringMode: true,
      categoryDirectionsJson: true,
    },
  },
} satisfies Prisma.LeagueSelect;

/**
 * Starts a league's next season: the same league, members and settings, an empty roster for every
 * team, and last season kept as history. Only the league's owner may. It creates no draft; the
 * commissioner sets one up next, and publishes the fixture after that.
 *
 * Last season's draft, rounds, matchups, lineups, scores and standings are not touched. They stay on
 * the old season, which every "current" read leaves out once `activeSeasonId` moves. Its final result
 * is frozen on the season row, because the settings that rank it can change from here. Rows that were
 * still open (waiver claims, trades, chat reports, bites) are closed here, because nothing will settle them later.
 *
 * Everything commits in one transaction under the League row lock, so two calls make one season: the
 * second reads the new `activeSeasonId` and is refused.
 */
export async function startNextSeason(input: StartNextSeasonInput): Promise<StartedSeason> {
  const { leagueId, userId, fromSeasonId } = input;
  const now = input.now ?? new Date();

  let started: StartedSeason;
  try {
    started = await prisma.$transaction(async (tx) => {
      await lockLeagueRowOrBusy(tx, leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
      const league = await tx.league.findUnique({ where: { id: leagueId }, select: leagueSelect });
      if (!league) throw new StartNextSeasonError('NOT_FOUND', 'League not found.', 404);
      if (league.ownerId !== userId || !(await isActiveMember(tx, leagueId, userId))) {
        throw new StartNextSeasonError(
          'OWNER_REQUIRED',
          'Only the league owner can start the next season.',
          403
        );
      }
      if (league.activeSeasonId !== fromSeasonId) {
        throw new StartNextSeasonError(
          'SEASON_ALREADY_STARTED',
          'The next season has already started. Refresh to see it.',
          409
        );
      }
      const { block, nextYear } = await loadSeasonRolloverState(tx, league, now);
      if (block) throw new StartNextSeasonError(block.code, block.message, 409);

      // While this season is still the league's active one, and before any setting is reset.
      const finalResult = await buildSeasonResult(tx, league, fromSeasonId);
      if (finalResult) {
        await tx.leagueSeason.update({
          where: { id: fromSeasonId },
          data: { finalResultJson: finalResult },
        });
      }
      await closeOpenBusiness(tx, { leagueId, seasonId: fromSeasonId, now });

      const season = await tx.leagueSeason.create({
        data: { leagueId, ...leagueSeasonData(nextYear) },
        select: { id: true },
      });
      await tx.league.update({ where: { id: leagueId }, data: { activeSeasonId: season.id } });
      await resetSettings(tx, league, season.id);
      await snapshotPriorSeasonRosters(tx, {
        leagueId,
        fromSeasonId,
        toSeasonId: season.id,
      });
      // Rosters and pre-draft queues name no season: they are always the current one's.
      await tx.leagueRosterPlayer.deleteMany({ where: { leagueId } });
      await tx.queueItem.deleteMany({ where: { member: { leagueId } } });
      // An imported team nobody claimed last season no longer holds a spot.
      await tx.leagueMigrationSlot.updateMany({
        where: { leagueId, status: 'UNCLAIMED' },
        data: { status: 'REMOVED' },
      });
      await carryActiveMutes(tx, {
        leagueId,
        fromSeasonId,
        toSeasonId: season.id,
        now,
      });
      return { seasonId: season.id, year: nextYear };
    }, INTERACTIVE_LEAGUE_LOCK.transaction);
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new StartNextSeasonError(
        'SEASON_YEAR_TAKEN',
        'This league already has a season for that year.',
        409
      );
    }
    throw error;
  }

  await announceSeasonStarted(leagueId, started);
  await moveOpenTabs(leagueId, fromSeasonId, started);
  return started;
}

async function isActiveMember(
  tx: Prisma.TransactionClient,
  leagueId: string,
  userId: string
): Promise<boolean> {
  const member = await tx.leagueMember.findFirst({
    where: { leagueId, userId },
    select: { isActive: true, status: true },
  });
  return member !== null && isActivePrismaMembership(member);
}

/** Closes the ended season's pending claims and waiver holds, open trades, reports and bites. */
async function closeOpenBusiness(
  tx: Prisma.TransactionClient,
  input: { leagueId: string; seasonId: string; now: Date }
): Promise<void> {
  const { leagueId, seasonId, now } = input;
  await tx.teamAction.updateMany({
    where: { leagueId, seasonId, status: 'PENDING' },
    data: { status: 'CANCELLED', processedAt: now },
  });
  await expirePendingTradesForSeason(tx, input);
  await closeSeasonReports(tx, { ...input, note: SEASON_ENDED });

  const openBites = await tx.leagueBite.findMany({
    where: { leagueId, seasonId, status: { in: ['OPEN', 'WAITING_LOCK'] } },
    select: { id: true, round: true, matchupId: true },
  });
  if (openBites.length === 0) return;
  await tx.leagueBite.updateMany({
    where: { id: { in: openBites.map((bite) => bite.id) } },
    data: { status: 'CANCELLED', cancelledBy: SEASON_ENDED, version: { increment: 1 } },
  });
  await tx.leagueCompetitionAudit.createMany({
    data: openBites.map((bite) => ({
      leagueId,
      eventType: 'BITE_CANCELLED' as const,
      payloadJson: {
        biteId: bite.id,
        round: bite.round,
        matchupId: bite.matchupId,
        reason: SEASON_ENDED,
      },
    })),
  });
}

/**
 * Puts the league back in setup. League settings are kept, except those that belong to one season:
 * the draft and trade dates, the excluded and first AFL rounds, and the Bloodsucker. The rules version
 * is not reset, so the next published fixture never reuses a version last season's rounds hold.
 */
async function resetSettings(
  tx: Prisma.TransactionClient,
  league: Prisma.LeagueGetPayload<{ select: typeof leagueSelect }>,
  newSeasonId: string
): Promise<void> {
  const { settings } = league;
  const [firstCategory] = normalizeFantasyCategoryKeys(league.categoriesJson, ['goals']);
  await tx.leagueSettings.update({
    where: { id: league.settingsId },
    data: {
      competitionStatus: 'SETUP',
      competitionPublishedAt: null,
      scoringSettingsLockedAt: null,
      // A start time left in place would start the new draft by itself as soon as it exists.
      startAt: null,
      keeperLockAt: null,
      tradeDeadline: null,
      bloodsuckerMemberId: null,
      competitionRulesJson: {
        ...normalizeCompetitionRules(settings.competitionRulesJson, firstCategory ?? 'goals'),
        seasonStartAflRound: DEFAULT_COMPETITION_RULES.seasonStartAflRound,
        excludedAflRounds: DEFAULT_COMPETITION_RULES.excludedAflRounds,
      },
    },
  });
  if (settings.bloodsuckerMemberId) {
    const leagueFormat = normalizeLeagueFormat(settings.leagueFormat);
    await tx.leagueCompetitionAudit.create({
      data: buildLeagueFormatAudit({
        leagueId: league.id,
        seasonId: newSeasonId,
        actorMemberId: null,
        before: { leagueFormat, bloodsuckerMemberId: settings.bloodsuckerMemberId },
        after: { leagueFormat, bloodsuckerMemberId: null },
        reason: 'SEASON_STARTED',
      }),
    });
  }
}

/**
 * Copies every team's final roster into `LeaguePriorRosterPlayer` for the new season
 * before `LeagueRosterPlayer` is cleared, so keeper leagues have a clean prior-season pool even if
 * keepers are turned on after rollover. A coach who deleted their account after the draft left a team
 * behind; its squad is copied too, for the coach who joins in their place (`inheritDepartedSquad`).
 */
async function snapshotPriorSeasonRosters(
  tx: Prisma.TransactionClient,
  input: { leagueId: string; fromSeasonId: string; toSeasonId: string }
): Promise<void> {
  if (!tx.leaguePriorRosterPlayer?.createMany || !tx.leagueRosterPlayer?.findMany) return;
  const rosterRows = await tx.leagueRosterPlayer.findMany({
    where: { leagueId: input.leagueId },
    select: { memberId: true, playerId: true },
  });
  if (rosterRows.length === 0) return;
  await tx.leaguePriorRosterPlayer.createMany({
    data: rosterRows.map((row) => ({
      leagueId: input.leagueId,
      seasonId: input.toSeasonId,
      sourceSeasonId: input.fromSeasonId,
      memberId: row.memberId,
      playerId: row.playerId,
    })),
    skipDuplicates: true,
  });
}

/** Chat starts empty, but a mute that is still running is a moderation decision, so it carries over. */
async function carryActiveMutes(
  tx: Prisma.TransactionClient,
  input: { leagueId: string; fromSeasonId: string; toSeasonId: string; now: Date }
): Promise<void> {
  const mutes = await tx.socialMute.findMany({
    where: {
      leagueId: input.leagueId,
      seasonId: input.fromSeasonId,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: input.now } }],
    },
    select: {
      leagueId: true,
      mutedUserId: true,
      mutedMemberId: true,
      createdByUserId: true,
      createdByMemberId: true,
      reason: true,
      startsAt: true,
      expiresAt: true,
    },
  });
  await tx.socialMute.createMany({
    data: mutes.map((mute) => ({ ...mute, seasonId: input.toSeasonId })),
  });
}

/** Best effort, after the commit: the season has started whether or not the post goes through. */
async function announceSeasonStarted(leagueId: string, season: StartedSeason): Promise<void> {
  try {
    const league = await prisma.league.findUnique({
      where: { id: leagueId },
      select: { settings: { select: { keeperCount: true } } },
    });
    const keepers =
      (league?.settings.keeperCount ?? 0) > 0
        ? ' Pick your keepers in the Draft tab before it starts.'
        : '';
    await publishLeagueSystemMessage({
      leagueId,
      seasonId: season.seasonId,
      eventType: SEASON_STARTED_EVENT_TYPE,
      relatedEntityId: season.seasonId,
      content: `The ${season.year} season has started. Every roster is empty until the draft.${keepers}`,
      context: { seasonId: season.seasonId, year: season.year },
    });
  } catch (error) {
    logger.warn('Failed to post the new season to league activity', {
      leagueId,
      seasonId: season.seasonId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Best effort, after the commit, like the post above. A browser that misses it moves when it next
 * reads the league's season from the server.
 */
async function moveOpenTabs(
  leagueId: string,
  endedSeasonId: string,
  season: StartedSeason
): Promise<void> {
  try {
    await publishSeasonStarted({ leagueId, endedSeasonId, seasonId: season.seasonId });
  } catch (error) {
    logger.warn('Failed to tell open tabs about the new season', {
      leagueId,
      seasonId: season.seasonId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
