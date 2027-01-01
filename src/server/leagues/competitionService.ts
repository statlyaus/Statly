import 'server-only';

import type { Prisma } from '@prisma/client';

import { getRoundMatches } from '@/server/etl/etlRoundData';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getLeagueRosterCapacity } from '@/server/rosters/rosterCapacity';
import { normalizeFantasyCategoryKeys } from '@/types/fantasyCategories';

import {
  activeSeasonIdOf,
  currentFixtureMatchupWhere,
  currentFixtureRoundWhere,
  roundlessMatchupWhere,
} from './activeSeason';
import { lockLeagueRow } from './leagueRowLock';
import { generateCompetitionSchedule, generateManualCompetitionSchedule } from './fixtureGenerator';
import {
  normalizeCompetitionRules,
  type CompetitionRules,
  validateCompetitionRules,
} from './competitionRules';
import { resolveBloodsuckerMemberId } from './leagueFormat';
import { normalizeLineupSlots } from './lineupSettings';
import { normalizeRoundMatchStatus, type RawRoundMatch } from './liveStatsAdapter';
import type { LeagueScoringMode } from './scoringTypes';
import { calculateStandingsRows } from './standingsService';

async function hydrateOfficialRoundTimings(
  schedule: ReturnType<typeof generateCompetitionSchedule>,
  season: number
) {
  const aflRounds = [...new Set(schedule.map((competitionRound) => competitionRound.aflRound))];
  const results = await Promise.all(
    aflRounds.map(async (aflRound) => {
      try {
        const matches = await getRoundMatches(season, aflRound);
        return [
          aflRound,
          normalizeRoundMatchStatus(matches as unknown as RawRoundMatch[]),
        ] as const;
      } catch (error) {
        logger.warn('Failed to hydrate official competition round timing', {
          season,
          aflRound,
          error: error instanceof Error ? error.message : String(error),
        });
        return [aflRound, normalizeRoundMatchStatus([])] as const;
      }
    })
  );
  const timingsByAflRound = new Map(results);

  return schedule.map((competitionRound) => {
    const timing = timingsByAflRound.get(competitionRound.aflRound);
    return {
      ...competitionRound,
      startsAt: timing?.earliestStartAt ?? null,
      endsAt: timing?.latestEndAt ?? null,
    };
  });
}

export type PublishCompetitionResult =
  | { ok: true; fixtureVersion: number; roundCount: number }
  | {
      ok: false;
      errors: string[];
      code?: 'COMPETITION_ALREADY_PUBLISHED' | 'BLOODSUCKER_MISSING';
    };

const PUBLISHED_COMPETITION_RULES_LOCKED_MESSAGE = 'Published competition rules cannot be changed.';

class CompetitionPublicationConflictError extends Error {}

const TEAMS_CHANGED_MESSAGE =
  'A team joined or left while the competition was publishing. Try publishing again.';

type CompetitionFixtureInput = {
  matchupId?: string | null;
  homeMemberId?: string | null;
  awayMemberId?: string | null;
  byeMemberId?: string | null;
};

type CompetitionFixtureMutationResult =
  | {
      ok: true;
      fixture: {
        id: string;
        round: number;
        homeMemberId: string | null;
        awayMemberId: string | null;
        byeMemberId: string | null;
      };
    }
  | { ok: false; error: string };

async function rebuildLeagueStandings(
  tx: Prisma.TransactionClient,
  {
    leagueId,
    seasonId,
    fixtureVersion,
    scoringMode,
  }: {
    leagueId: string;
    seasonId: string;
    fixtureVersion: number;
    scoringMode: LeagueScoringMode;
  }
) {
  const [members, finalizedScores] = await Promise.all([
    tx.leagueMember.findMany({ where: { leagueId, isActive: true }, select: { id: true } }),
    tx.leagueMatchupScore.findMany({
      where: {
        leagueId,
        seasonId,
        status: 'FINAL',
        matchup: { fixtureVersion, phase: 'REGULAR' },
      },
    }),
  ]);
  const standings = calculateStandingsRows({
    scoringMode,
    memberIds: members.map((member) => member.id),
    finalizedScores,
  });

  await tx.leagueStanding.deleteMany({ where: { leagueId, seasonId } });
  if (standings.length > 0) {
    await tx.leagueStanding.createMany({
      data: standings.map((standing) => ({ leagueId, seasonId, ...standing })),
    });
  }

  return standings.length;
}

export async function publishCompetition({
  leagueId,
  actorMemberId,
  rules,
}: {
  leagueId: string;
  actorMemberId: string;
  rules?: CompetitionRules;
}): Promise<PublishCompetitionResult> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    include: {
      settings: true,
      members: { where: { isActive: true }, orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }] },
      activeSeason: { select: { year: true } },
    },
  });
  if (!league?.settings) return { ok: false, errors: ['League settings were not found.'] };
  // Publication happens only from setup. Publishing over a live season would delete its scores,
  // standings and lineups; later changes go through commissioner overrides. A departure before the
  // draft withdraws the fixture and puts the league back in setup (fixtureWithdrawal.ts).
  if (league.settings.competitionStatus !== 'SETUP') {
    return {
      ok: false,
      code: 'COMPETITION_ALREADY_PUBLISHED',
      errors: [PUBLISHED_COMPETITION_RULES_LOCKED_MESSAGE],
    };
  }
  if (!league.activeSeasonId)
    return { ok: false, errors: ['An active league season is required.'] };
  // BR-08: a Bloodsucker league publishes only once its Bloodsucker is set and still active.
  if (
    league.settings.leagueFormat === 'BLOODSUCKER' &&
    !resolveBloodsuckerMemberId(
      league.settings,
      league.members.map((member) => member.id)
    )
  ) {
    return {
      ok: false,
      code: 'BLOODSUCKER_MISSING',
      errors: ['Choose a Bloodsucker before publishing the competition.'],
    };
  }
  const seasonId = league.activeSeasonId;

  const categories = normalizeFantasyCategoryKeys(league.categoriesJson, ['goals']);
  const effectiveRules =
    rules ??
    normalizeCompetitionRules(league.settings.competitionRulesJson, categories[0] ?? 'goals');
  const validationIssues = validateCompetitionRules({
    rules: effectiveRules,
    teamCount: league.members.length,
    categories,
    lineupSlots: normalizeLineupSlots(league.settings.lineupSlotsJson),
    rosterCapacity: getLeagueRosterCapacity(league.settings),
  });
  if (validationIssues.length) {
    return { ok: false, errors: validationIssues.map((issue) => issue.message) };
  }

  const fixtureVersion = league.settings.competitionRulesVersion + 1;
  const generatedSchedule =
    effectiveRules.fixtureGenerationMode === 'AUTOMATIC'
      ? generateCompetitionSchedule({
          memberIds: league.members.map((member) => member.id),
          fixtureVersion,
          seasonStartAflRound: effectiveRules.seasonStartAflRound,
          regularSeasonRounds: effectiveRules.regularSeasonRounds,
          excludedAflRounds: effectiveRules.excludedAflRounds,
          finalsTeams: effectiveRules.finalsTeams,
        })
      : generateManualCompetitionSchedule({
          fixtureVersion,
          seasonStartAflRound: effectiveRules.seasonStartAflRound,
          regularSeasonRounds: effectiveRules.regularSeasonRounds,
          excludedAflRounds: effectiveRules.excludedAflRounds,
          finalsTeams: effectiveRules.finalsTeams,
        });
  // Round timings belong to the season being published, which can be in a different calendar year.
  const schedule = await hydrateOfficialRoundTimings(
    generatedSchedule,
    league.activeSeason?.year ?? new Date().getFullYear()
  );
  const publishedAt = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      // Joins and removals take the League row first, so holding it here means the teams cannot
      // change before this commits, and a join that waits sees the published competition.
      await lockLeagueRow(tx, leagueId);
      const currentMembers = await tx.leagueMember.findMany({
        where: { leagueId, isActive: true },
        select: { id: true },
      });
      const scheduledIds = new Set(league.members.map((member) => member.id));
      if (
        currentMembers.length !== scheduledIds.size ||
        currentMembers.some((member) => !scheduledIds.has(member.id))
      ) {
        throw new CompetitionPublicationConflictError(TEAMS_CHANGED_MESSAGE);
      }

      const versionClaim = await tx.leagueSettings.updateMany({
        where: {
          id: league.settingsId,
          competitionRulesVersion: league.settings.competitionRulesVersion,
          competitionStatus: 'SETUP',
        },
        data: { competitionRulesVersion: { increment: 1 } },
      });
      if (versionClaim.count !== 1) {
        throw new CompetitionPublicationConflictError();
      }

      // Clear any derived competition data left before publication (setup lineups, a withdrawn fixture).
      // Delete results provide bounded audit evidence without retaining arbitrary row snapshots.
      const resetSummary = {
        matchupScores: (await tx.leagueMatchupScore.deleteMany({ where: { leagueId, seasonId } }))
          .count,
        standings: (await tx.leagueStanding.deleteMany({ where: { leagueId, seasonId } })).count,
        lineups: (
          await tx.leagueLineup.deleteMany({
            where: { leagueId, seasonId },
          })
        ).count,
        matchups: (
          await tx.leagueMatchup.deleteMany({
            where: {
              leagueId,
              OR: [
                { competitionRound: { seasonId } },
                // Only a first season's leftovers: an earlier season's are history.
                roundlessMatchupWhere({ leagueId, seasonId }),
              ],
            },
          })
        ).count,
        competitionRounds: (
          await tx.leagueCompetitionRound.deleteMany({ where: { leagueId, seasonId } })
        ).count,
      };

      for (const generatedRound of schedule) {
        const competitionRound = await tx.leagueCompetitionRound.create({
          data: {
            leagueId,
            seasonId,
            fixtureVersion,
            round: generatedRound.round,
            aflRound: generatedRound.aflRound,
            phase: generatedRound.phase,
            status:
              generatedRound.status === 'NO_MATCHUP'
                ? 'NO_MATCHUP'
                : generatedRound.startsAt
                  ? 'SCHEDULED'
                  : 'PENDING',
            startsAt: generatedRound.startsAt,
            endsAt: generatedRound.endsAt,
            publishedAt,
          },
        });

        if (generatedRound.fixtures.length) {
          await tx.leagueMatchup.createMany({
            data: generatedRound.fixtures.map((fixture) => ({
              leagueId,
              round: fixture.round,
              fixtureVersion,
              competitionRoundId: competitionRound.id,
              phase: fixture.phase,
              bracketKey: fixture.bracketKey,
              homeMemberId: fixture.homeMemberId,
              awayMemberId: fixture.awayMemberId,
              byeMemberId: fixture.byeMemberId,
              startsAt: generatedRound.startsAt,
              endsAt: generatedRound.endsAt,
            })),
          });
        }
      }

      await tx.leagueSettings.update({
        where: { id: league.settingsId },
        data: {
          competitionStatus: 'PENDING',
          competitionRulesJson: effectiveRules,
          competitionPublishedAt: publishedAt,
          // Categories, directions and scoring mode stop being editable from this moment.
          scoringSettingsLockedAt: publishedAt,
        },
      });
      await tx.leagueCompetitionAudit.create({
        data: {
          leagueId,
          actorMemberId,
          eventType: 'RULES_PUBLISHED',
          payloadJson: {
            fixtureVersion,
            rules: effectiveRules,
            roundCount: schedule.length,
            resetDerivedCompetitionData: true,
            resetSummary,
          },
        },
      });
    });
  } catch (error) {
    if (error instanceof CompetitionPublicationConflictError) {
      return {
        ok: false,
        errors: [
          error.message ||
            'Competition rules changed while publication was in progress. Try publishing again.',
        ],
      };
    }
    throw error;
  }

  return { ok: true, fixtureVersion, roundCount: schedule.length };
}

/** Takes the League row lock, then finds a round of the published fixture that can still change. */
async function lockEditableRound(
  tx: Prisma.TransactionClient,
  { leagueId, round }: { leagueId: string; round: number }
) {
  await lockLeagueRow(tx, leagueId);
  const league = await tx.league.findUnique({
    where: { id: leagueId },
    select: {
      activeSeasonId: true,
      settings: { select: { competitionRulesVersion: true, scoringMode: true } },
    },
  });
  const fixtureVersion = league?.settings.competitionRulesVersion ?? 0;
  const scoringMode = league?.settings.scoringMode as LeagueScoringMode | undefined;
  if (!league || !fixtureVersion || !scoringMode) {
    return { ok: false as const, error: 'Publish competition rules before editing fixtures.' };
  }
  const seasonId = activeSeasonIdOf({ id: leagueId, activeSeasonId: league.activeSeasonId });

  const competitionRound = await tx.leagueCompetitionRound.findFirst({
    where: { ...currentFixtureRoundWhere({ leagueId, seasonId, fixtureVersion }), round },
  });
  if (!competitionRound || competitionRound.status === 'NO_MATCHUP') {
    return { ok: false as const, error: 'The selected round cannot contain fixtures.' };
  }
  if (competitionRound.status === 'FINAL') {
    return { ok: false as const, error: 'Finalized rounds cannot be edited.' };
  }
  return { ok: true as const, seasonId, fixtureVersion, scoringMode, competitionRound };
}

export async function saveCompetitionFixture({
  leagueId,
  round,
  actorMemberId,
  fixture,
}: {
  leagueId: string;
  round: number;
  actorMemberId: string;
  fixture: CompetitionFixtureInput;
}): Promise<CompetitionFixtureMutationResult> {
  const homeMemberId = fixture.homeMemberId || null;
  const awayMemberId = fixture.awayMemberId || null;
  const byeMemberId = fixture.byeMemberId || null;
  const isMatchup =
    Boolean(homeMemberId) && Boolean(awayMemberId) && !byeMemberId && homeMemberId !== awayMemberId;
  const isBye = Boolean(byeMemberId) && !homeMemberId && !awayMemberId;

  if (!Number.isSafeInteger(round) || round < 1) {
    return { ok: false, error: 'Choose a valid competition round.' };
  }
  if (!isMatchup && !isBye) {
    return {
      ok: false,
      error: 'Choose two different matchup teams or one bye team.',
    };
  }

  const result = await prisma.$transaction(async (tx) => {
    const editable = await lockEditableRound(tx, { leagueId, round });
    if (!editable.ok) return editable;
    const { seasonId, fixtureVersion, scoringMode, competitionRound } = editable;

    const participantIds = [homeMemberId, awayMemberId, byeMemberId].filter(
      (memberId): memberId is string => Boolean(memberId)
    );
    const memberCount = await tx.leagueMember.count({
      where: { leagueId, isActive: true, id: { in: participantIds } },
    });
    if (memberCount !== participantIds.length) {
      return { ok: false as const, error: 'Every fixture team must belong to this league.' };
    }

    const existingFixture = fixture.matchupId
      ? await tx.leagueMatchup.findFirst({
          where: {
            ...currentFixtureMatchupWhere({ leagueId, seasonId, fixtureVersion }),
            id: fixture.matchupId,
            round,
          },
        })
      : null;
    if (fixture.matchupId && !existingFixture) {
      return { ok: false as const, error: 'The fixture was not found in this round.' };
    }
    if (existingFixture?.bracketKey) {
      return {
        ok: false as const,
        error: 'Finals bracket participants are assigned automatically from results.',
      };
    }
    if (competitionRound.phase === 'FINALS' && !existingFixture) {
      return {
        ok: false as const,
        error: 'Finals fixtures must use the published bracket slots.',
      };
    }

    const collision = await tx.leagueMatchup.findFirst({
      where: {
        ...currentFixtureMatchupWhere({ leagueId, seasonId, fixtureVersion }),
        round,
        ...(existingFixture ? { id: { not: existingFixture.id } } : {}),
        AND: {
          OR: participantIds.flatMap((memberId) => [
            { homeMemberId: memberId },
            { awayMemberId: memberId },
            { byeMemberId: memberId },
          ]),
        },
      },
      select: {
        homeMember: { select: { teamName: true } },
        awayMember: { select: { teamName: true } },
        byeMember: { select: { teamName: true } },
      },
    });
    if (collision) {
      const { homeMember, awayMember, byeMember } = collision;
      return {
        ok: false as const,
        error: byeMember
          ? `${byeMember.teamName} already has the bye in Round ${round}.`
          : `${homeMember?.teamName ?? 'To be decided'} v ${awayMember?.teamName ?? 'To be decided'} is already set for Round ${round}.`,
      };
    }

    const previousFixture = existingFixture
      ? {
          homeMemberId: existingFixture.homeMemberId,
          awayMemberId: existingFixture.awayMemberId,
          byeMemberId: existingFixture.byeMemberId,
        }
      : null;
    const savedFixture = existingFixture
      ? await tx.leagueMatchup.update({
          where: { id: existingFixture.id },
          data: {
            homeMemberId,
            awayMemberId,
            byeMemberId,
            status: 'SCHEDULED',
            finalizedAt: null,
            winnerMemberId: null,
            homeCategoryWins: 0,
            awayCategoryWins: 0,
            drawnCategories: 0,
          },
        })
      : await tx.leagueMatchup.create({
          data: {
            leagueId,
            fixtureVersion,
            competitionRoundId: competitionRound.id,
            round,
            phase: competitionRound.phase,
            homeMemberId,
            awayMemberId,
            byeMemberId,
            startsAt: competitionRound.startsAt,
            endsAt: competitionRound.endsAt,
          },
        });

    if (existingFixture) {
      // No Losers per-player rows belong to the old pairing too; the next scoring run rebuilds them.
      await tx.leagueMatchupPlayerScore.deleteMany({ where: { matchupId: existingFixture.id } });
    }
    const removedScores = existingFixture
      ? await tx.leagueMatchupScore.deleteMany({ where: { matchupId: existingFixture.id } })
      : { count: 0 };
    const rebuiltStandings =
      removedScores.count > 0
        ? await rebuildLeagueStandings(tx, {
            leagueId,
            seasonId,
            fixtureVersion,
            scoringMode,
          })
        : 0;

    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId,
        actorMemberId,
        eventType: 'FIXTURE_EDITED',
        payloadJson: {
          round,
          fixtureId: savedFixture.id,
          previousFixture,
          fixture: { homeMemberId, awayMemberId, byeMemberId },
          removedScores: removedScores.count,
          rebuiltStandings,
        },
      },
    });

    return {
      ok: true as const,
      fixture: {
        id: savedFixture.id,
        round,
        homeMemberId,
        awayMemberId,
        byeMemberId,
      },
    };
  });

  if (!result.ok) return result;

  return result;
}

/**
 * Exchanges one team in a fixture with a team playing, or on the bye, elsewhere in the same round,
 * so a full round can change without deleting anything.
 */
export async function swapCompetitionFixtureTeams({
  leagueId,
  round,
  actorMemberId,
  matchupId,
  outgoingMemberId,
  incomingMemberId,
}: {
  leagueId: string;
  round: number;
  actorMemberId: string;
  matchupId: string;
  outgoingMemberId: string;
  incomingMemberId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  return prisma.$transaction(async (tx) => {
    const editable = await lockEditableRound(tx, { leagueId, round });
    if (!editable.ok) return editable;
    const { seasonId, fixtureVersion, competitionRound } = editable;
    const { status, phase, startsAt } = competitionRound;
    if (status === 'LOCKED' || (startsAt && startsAt <= new Date())) {
      return { ok: false, error: `Round ${round} has started, so its teams cannot be swapped.` };
    }
    if (phase === 'FINALS') {
      return {
        ok: false,
        error: 'Finals bracket participants are assigned automatically from results.',
      };
    }

    const fixtures = await tx.leagueMatchup.findMany({
      where: { ...currentFixtureMatchupWhere({ leagueId, seasonId, fixtureVersion }), round },
      select: { id: true, homeMemberId: true, awayMemberId: true, byeMemberId: true },
    });
    const holds = (fixture: (typeof fixtures)[number], memberId: string) =>
      [fixture.homeMemberId, fixture.awayMemberId, fixture.byeMemberId].includes(memberId);
    const edited = fixtures.find(({ id }) => id === matchupId);
    const other = fixtures.find(
      (fixture) => fixture.id !== matchupId && holds(fixture, incomingMemberId)
    );
    // Someone else may have changed the round since the commissioner's page loaded.
    if (!edited || !holds(edited, outgoingMemberId) || !other) {
      return {
        ok: false,
        error: `Round ${round} has changed since this page loaded. Reload it, then try again.`,
      };
    }

    const exchange = (memberId: string | null) =>
      memberId === outgoingMemberId
        ? incomingMemberId
        : memberId === incomingMemberId
          ? outgoingMemberId
          : memberId;
    for (const { id, ...previousFixture } of [edited, other]) {
      const fixture = {
        homeMemberId: exchange(previousFixture.homeMemberId),
        awayMemberId: exchange(previousFixture.awayMemberId),
        byeMemberId: exchange(previousFixture.byeMemberId),
      };
      await tx.leagueMatchup.update({ where: { id }, data: fixture });
      await tx.leagueCompetitionAudit.create({
        data: {
          leagueId,
          actorMemberId,
          eventType: 'FIXTURE_EDITED',
          payloadJson: { round, fixtureId: id, previousFixture, fixture, swapped: true },
        },
      });
    }
    return { ok: true };
  });
}

export async function deleteCompetitionFixture({
  leagueId,
  round,
  actorMemberId,
  matchupId,
}: {
  leagueId: string;
  round: number;
  actorMemberId: string;
  matchupId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const result = await prisma.$transaction(async (tx) => {
    await lockLeagueRow(tx, leagueId);
    const league = await tx.league.findUnique({
      where: { id: leagueId },
      select: {
        activeSeasonId: true,
        settings: { select: { competitionRulesVersion: true, scoringMode: true } },
      },
    });
    const fixtureVersion = league?.settings.competitionRulesVersion ?? 0;
    const scoringMode = league?.settings.scoringMode as LeagueScoringMode | undefined;
    if (!league || !fixtureVersion || !scoringMode) {
      return { ok: false as const, error: 'Publish competition rules before editing fixtures.' };
    }
    const seasonId = activeSeasonIdOf({ id: leagueId, activeSeasonId: league.activeSeasonId });

    const fixture = await tx.leagueMatchup.findFirst({
      where: {
        ...currentFixtureMatchupWhere({ leagueId, seasonId, fixtureVersion }),
        id: matchupId,
        round,
      },
      include: { competitionRound: { select: { status: true } } },
    });
    if (!fixture) return { ok: false as const, error: 'The fixture was not found.' };
    if (fixture.competitionRound?.status === 'FINAL') {
      return { ok: false as const, error: 'Finalized rounds cannot be edited.' };
    }
    if (fixture.bracketKey) {
      return {
        ok: false as const,
        error: 'Finals bracket fixtures cannot be deleted. Edit the participants instead.',
      };
    }

    const affectedMemberIds = [
      fixture.homeMemberId,
      fixture.awayMemberId,
      fixture.byeMemberId,
    ].filter((memberId): memberId is string => Boolean(memberId));
    const removedScores = await tx.leagueMatchupScore.deleteMany({ where: { matchupId } });
    const rebuiltStandings =
      removedScores.count > 0
        ? await rebuildLeagueStandings(tx, {
            leagueId,
            seasonId,
            fixtureVersion,
            scoringMode,
          })
        : 0;
    await tx.leagueMatchup.delete({ where: { id: matchupId } });
    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId,
        actorMemberId,
        eventType: 'FIXTURE_EDITED',
        payloadJson: {
          round,
          fixtureId: matchupId,
          fixtureDeleted: true,
          affectedMemberIds,
          removedScores: removedScores.count,
          rebuiltStandings,
        },
      },
    });
    return { ok: true as const };
  });

  if (!result.ok) return result;
  return result;
}

export async function setCompetitionRoundFallbackDeadline({
  leagueId,
  round,
  actorMemberId,
  fallbackLockAt,
  now = new Date(),
}: {
  leagueId: string;
  round: number;
  actorMemberId: string;
  fallbackLockAt: Date;
  now?: Date;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const result = await prisma.$transaction(async (tx) => {
    // Only a round of the current fixture: the active season's, at the current rules version.
    const league = await tx.league.findUnique({
      where: { id: leagueId },
      select: { activeSeasonId: true, settings: { select: { competitionRulesVersion: true } } },
    });
    const competitionRound = league
      ? await tx.leagueCompetitionRound.findFirst({
          where: {
            ...currentFixtureRoundWhere({
              leagueId,
              seasonId: activeSeasonIdOf({ id: leagueId, activeSeasonId: league.activeSeasonId }),
              fixtureVersion: league.settings.competitionRulesVersion,
            }),
            round,
          },
        })
      : null;
    if (!competitionRound) return { ok: false as const, error: 'Competition round was not found.' };
    if (competitionRound.status !== 'PENDING') {
      return {
        ok: false as const,
        error: 'A fallback deadline can only be set while fixture data is pending.',
      };
    }
    const pendingSince = competitionRound.publishedAt ?? competitionRound.createdAt;
    const fallbackAvailableAt = new Date(pendingSince.getTime() + 24 * 60 * 60 * 1000);
    if (now < fallbackAvailableAt) {
      return {
        ok: false as const,
        error: `A fallback deadline becomes available after fixture data has been pending for 24 hours (${fallbackAvailableAt.toISOString()}).`,
      };
    }
    if (fallbackLockAt <= now) {
      return { ok: false as const, error: 'Choose a future fallback deadline.' };
    }

    const knownLockOrStartAt = [competitionRound.lockedAt, competitionRound.startsAt]
      .filter((value): value is Date => value !== null)
      .sort((left, right) => left.getTime() - right.getTime())[0];
    if (knownLockOrStartAt && fallbackLockAt > knownLockOrStartAt) {
      return {
        ok: false as const,
        error: 'The fallback deadline cannot be later than the known round lock or AFL start.',
      };
    }

    const update = await tx.leagueCompetitionRound.updateMany({
      where: {
        id: competitionRound.id,
        status: 'PENDING',
        startsAt: competitionRound.startsAt,
        lockedAt: competitionRound.lockedAt,
      },
      data: { fallbackLockAt },
    });
    if (update.count !== 1) {
      return {
        ok: false as const,
        error: 'Round fixture data changed while the fallback deadline was being saved. Try again.',
      };
    }

    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId,
        actorMemberId,
        eventType: 'DEADLINE_OVERRIDDEN',
        payloadJson: { round, fallbackLockAt: fallbackLockAt.toISOString() },
      },
    });
    return { ok: true as const };
  });

  if (!result.ok) return result;

  return result;
}
