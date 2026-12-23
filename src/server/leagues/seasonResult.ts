import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { readStoredForfeit } from '@/lib/leagues/forfeit';

import { loadDepartedFinalists } from './departedFinalists';
import { loadFrozenFinalsSeeds } from './finalsSeeds';
import { resolveGrandFinalChampion } from './seasonChampion';
import { loadSeasonLadder, seasonRulesOf } from './seasonLadder';

// The final result of a season, frozen in `LeagueSeason.finalResultJson` when the league starts its
// next one. The ladder is ranked from settings that belong to the league and change after that, so a
// past season is only ever shown from here and never ranked again. It holds member ids and numbers and
// no names: account deletion renames the member row, and a name copied here would outlive it.

const memberId = z.string().min(1);
const count = z.number().int().nonnegative();

const championSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.enum([
      'GRAND_FINAL_WINNER',
      'HIGHER_SEED',
      'GRAND_FINAL_FORFEITED',
      'LADDER_LEADER',
    ]),
    memberId,
  }),
  z.object({
    outcome: z.enum(['GRAND_FINAL_DRAWN', 'GRAND_FINAL_NOT_PLAYED']),
    memberId: z.null(),
  }),
]);

const seasonResultSchema = z.object({
  version: z.literal(1),
  rules: z.object({
    categories: z.array(z.string()),
    categoryDirections: z.record(z.string(), z.enum(['HIGH_WINS', 'LOW_WINS'])),
    standingsTieBreakCategory: z.string(),
    finalsTeams: count,
    regularSeasonRounds: count,
    scoringMode: z.enum(['H2H_EACH_CATEGORY', 'H2H_MOST_CATEGORIES']),
    leagueFormat: z.string(),
    fixtureVersion: count,
  }),
  /** In final order: the first row finished first. */
  ladder: z
    .array(
      z.object({
        memberId,
        wins: count,
        losses: count,
        draws: count,
        categoryWins: count,
        categoryLosses: count,
        categoryDraws: count,
        pointsFor: z.number(),
        pointsAgainst: z.number(),
        tieBreakCategoryTotal: z.number().nullable(),
      })
    )
    .min(1),
  finals: z.array(
    z.object({
      round: count,
      bracketKey: z.string().nullable(),
      status: z.enum(['SCHEDULED', 'LIVE', 'FINAL']),
      homeMemberId: memberId.nullable(),
      awayMemberId: memberId.nullable(),
      homeCategoryWins: count,
      awayCategoryWins: count,
      drawnCategories: count,
      winnerMemberId: memberId.nullable(),
      /** The side that forfeited, or both. Absent on a played final. */
      forfeit: z.enum(['home', 'away', 'both']).optional(),
    })
  ),
  /** The seeds the bracket was played from, best first. */
  finalsSeeds: z.array(memberId).nullable(),
  grandFinalMemberIds: z.tuple([memberId, memberId]).nullable(),
  bloodsuckerMemberId: memberId.nullable(),
  champion: championSchema,
});

export type SeasonResult = z.infer<typeof seasonResultSchema>;

/** The stored result, or null when there is none or it cannot be read. */
export function parseSeasonResult(stored: unknown): SeasonResult | null {
  const parsed = seasonResultSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

type EndedLeague = Parameters<typeof seasonRulesOf>[0] & {
  id: string;
  settings: { leagueFormat: string; bloodsuckerMemberId: string | null };
};

/**
 * Builds the result of the league's active season. Call it before the next season is created and
 * before any setting is reset. Null for a season no team played, which has no result to keep.
 */
export async function buildSeasonResult(
  tx: Prisma.TransactionClient,
  league: EndedLeague,
  seasonId: string
): Promise<SeasonResult | null> {
  const rules = seasonRulesOf(league);
  const { leagueFormat, bloodsuckerMemberId } = league.settings;
  const { ladder, matchups, grandFinal } = await loadSeasonLadder(tx, {
    leagueId: league.id,
    seasonId,
    rules,
    teams: 'PLAYED',
  });
  if (ladder.length === 0) return null;
  const finalsSeeds =
    rules.finalsTeams > 0 ? await loadFrozenFinalsSeeds(tx, league.id, rules.fixtureVersion) : null;

  const finals = matchups.filter((matchup) => matchup.phase === 'FINALS');
  const finalsScores = await tx.leagueMatchupScore.findMany({
    where: { matchupId: { in: finals.map((matchup) => matchup.id) }, status: 'FINAL' },
    select: { matchupId: true, memberId: true, categoriesJson: true },
  });
  const forfeitOf = (matchup: (typeof finals)[number]) =>
    readStoredForfeit(
      finalsScores.find(
        (score) => score.matchupId === matchup.id && score.memberId === matchup.homeMemberId
      )?.categoriesJson
    );

  const departedFinalists = grandFinal
    ? (await loadDepartedFinalists(tx, league.id, [grandFinal])).get(grandFinal.id)
    : undefined;

  // Checked here too, so a result that could not be read back stops the rollover instead of being kept.
  return seasonResultSchema.parse({
    version: 1,
    rules: { ...rules, leagueFormat },
    ladder: ladder.map((row) => ({
      memberId: row.memberId,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
      categoryWins: row.categoryWins,
      categoryLosses: row.categoryLosses,
      categoryDraws: row.categoryDraws,
      pointsFor: row.pointsFor,
      pointsAgainst: row.pointsAgainst,
      tieBreakCategoryTotal: row.tieBreakCategoryTotal,
    })),
    finals: finals.map((matchup) => ({
      round: matchup.round,
      bracketKey: matchup.bracketKey,
      status: matchup.status,
      homeMemberId: matchup.homeMemberId,
      awayMemberId: matchup.awayMemberId,
      homeCategoryWins: matchup.homeCategoryWins,
      awayCategoryWins: matchup.awayCategoryWins,
      drawnCategories: matchup.drawnCategories,
      winnerMemberId: matchup.winnerMemberId,
      forfeit: forfeitOf(matchup),
    })),
    finalsSeeds,
    grandFinalMemberIds:
      grandFinal?.homeMemberId && grandFinal.awayMemberId
        ? [grandFinal.homeMemberId, grandFinal.awayMemberId]
        : null,
    bloodsuckerMemberId: leagueFormat === 'BLOODSUCKER' ? bloodsuckerMemberId : null,
    // A league with a finals series never falls back to its ladder leader.
    champion:
      rules.finalsTeams > 0
        ? resolveGrandFinalChampion(grandFinal, finalsSeeds, departedFinalists)
        : { outcome: 'LADDER_LEADER', memberId: ladder[0]!.memberId },
  } satisfies SeasonResult);
}
