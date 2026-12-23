import 'server-only';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';

import { currentFixtureMatchupWhere } from './activeSeason';
import { loadDepartedFinalists } from './departedFinalists';
import {
  advanceFinalsBracket,
  type FinalsBracketKey,
  type FinalsTeamCount,
} from './finalsProgression';
import { loadFrozenFinalsSeeds } from './finalsSeeds';

/**
 * Gives each finals fixture its two teams once they are known: the opening finals from the seeds, the
 * later ones from the results so far. A fixture that has its teams is never changed, so it is safe to
 * run again at any time.
 */
export async function synchronizeFinalsFixtures({
  leagueId,
  seasonId,
  fixtureVersion,
  finalsTeams,
  rankSeeds,
}: {
  leagueId: string;
  seasonId: string;
  fixtureVersion: number;
  finalsTeams: FinalsTeamCount;
  /** The seeds, best first, asked for only when none are frozen. Null while they cannot be fixed. */
  rankSeeds: () => Promise<readonly string[] | null>;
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
  const frozenSeeds = await loadFrozenFinalsSeeds(prisma, leagueId, fixtureVersion);
  const seeds = frozenSeeds ?? (await rankSeeds());
  if (!seeds) return { updated: 0 };
  if (seeds.length !== finalsTeams) {
    // The finals cannot start or go on, and nothing else will fix it. An empty frozen list is one that
    // cannot be read (finalsSeeds.ts). See docs/runbooks/monitoring-and-alerts.md.
    logger.error('Finals seeding failed: wrong number of seeds', {
      leagueId,
      seasonId,
      fixtureVersion,
      finalsTeams,
      seedMemberIds: seeds,
      seedsWereFrozen: frozenSeeds !== null,
    });
    return { updated: 0 };
  }

  const departedFinalists = await loadDepartedFinalists(prisma, leagueId, finalsFixtures);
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
        departedMemberIds: departedFinalists.get(fixture.id),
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
