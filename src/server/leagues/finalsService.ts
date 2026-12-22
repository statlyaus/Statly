import 'server-only';

import { prisma } from '@/lib/prisma';

import { currentFixtureMatchupWhere } from './activeSeason';
import {
  advanceFinalsBracket,
  type FinalsBracketKey,
  type FinalsTeamCount,
} from './finalsProgression';

export async function synchronizeFinalsFixtures({
  leagueId,
  seasonId,
  fixtureVersion,
  finalsTeams,
  orderedRegularSeasonMemberIds,
}: {
  leagueId: string;
  seasonId: string;
  fixtureVersion: number;
  finalsTeams: FinalsTeamCount;
  orderedRegularSeasonMemberIds: readonly string[];
}) {
  const finalsFixtures = await prisma.leagueMatchup.findMany({
    where: {
      ...currentFixtureMatchupWhere({ leagueId, seasonId, fixtureVersion }),
      phase: 'FINALS',
      bracketKey: { not: null },
    },
    orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
  });
  if (!finalsFixtures.length) return { updated: 0 };

  // Seeds are fixed by the first seeding of this fixture version, recorded in its audit row. A later
  // re-score of a regular round, or a finalist leaving, changes the live ladder but not the bracket.
  const firstSeeding = await prisma.leagueCompetitionAudit.findFirst({
    where: {
      leagueId,
      eventType: 'FINALS_RESEEDED',
      payloadJson: { path: ['fixtureVersion'], equals: fixtureVersion },
    },
    orderBy: { createdAt: 'asc' },
    select: { payloadJson: true },
  });
  const frozenSeeds = (firstSeeding?.payloadJson as { seeds?: string[] } | undefined)?.seeds;
  const seeds = frozenSeeds ?? orderedRegularSeasonMemberIds;
  if (seeds.length !== finalsTeams) return { updated: 0 };

  const finalizedOutcomes = finalsFixtures.flatMap((fixture) => {
    if (
      fixture.status !== 'FINAL' ||
      !fixture.bracketKey ||
      !fixture.homeMemberId ||
      !fixture.awayMemberId
    ) {
      return [];
    }
    return [
      {
        bracketKey: fixture.bracketKey as FinalsBracketKey,
        homeMemberId: fixture.homeMemberId,
        awayMemberId: fixture.awayMemberId,
        homeCategoryWins: fixture.homeCategoryWins,
        awayCategoryWins: fixture.awayCategoryWins,
      },
    ];
  });
  const assignments = advanceFinalsBracket({
    finalsTeams,
    orderedRegularSeasonMemberIds: seeds,
    finalizedOutcomes,
  });
  let updated = 0;

  await prisma.$transaction(async (tx) => {
    for (const assignment of assignments) {
      const fixture = finalsFixtures.find(
        (candidate) => candidate.bracketKey === assignment.bracketKey
      );
      if (!fixture || fixture.status === 'FINAL' || fixture.homeMemberId || fixture.awayMemberId) {
        continue;
      }

      const update = await tx.leagueMatchup.updateMany({
        where: {
          id: fixture.id,
          status: 'SCHEDULED',
          homeMemberId: null,
          awayMemberId: null,
        },
        data: {
          homeMemberId: assignment.homeMemberId,
          awayMemberId: assignment.awayMemberId,
        },
      });
      updated += update.count;
    }

    if (updated > 0) {
      await tx.leagueCompetitionAudit.create({
        data: {
          leagueId,
          eventType: 'FINALS_RESEEDED',
          payloadJson: { fixtureVersion, seeds, assignments, updated },
        },
      });
    }
  });

  return { updated };
}
