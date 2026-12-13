import { prisma } from '@/lib/prisma';
import { activeSeasonIdOf } from '@/server/leagues/activeSeason';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { normalizeCompetitionRules } from '@/server/leagues/competitionRules';
import { parseLeagueCategories } from '@/server/leagues/defaultLineups';
import { aggregateFinalizedCategoryTotals } from '@/server/leagues/matchupReadModel';
import type { LeagueScoringMode } from '@/server/leagues/scoringTypes';
import { buildLeagueStandings } from '@/server/leagues/standingsReadModel';

import { buildStandingsHistory, type StandingsHistory } from './standingsHistory';
import { TEAM_SYMBOL_FRAMING_SELECT } from '@/lib/teamSymbol';

export interface LeagueStandingsHistory extends StandingsHistory {
  regularSeasonRounds: number;
}

/**
 * The league ladder (ordered exactly as the Overview and Matchups ladders) plus every round's
 * results, for the Standings page.
 */
export async function loadLeagueStandingsHistory(
  leagueId: string
): Promise<LeagueStandingsHistory | null> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    include: { settings: true },
  });
  if (!league?.settings) return null;

  const categories = parseLeagueCategories(league.categoriesJson);
  const rules = normalizeCompetitionRules(
    league.settings.competitionRulesJson,
    categories[0] ?? 'goals'
  );
  const categoryDirections = normalizeCategoryDirections(
    categories,
    league.settings.categoryDirectionsJson
  );
  const fixtureVersion = league.settings.competitionRulesVersion;
  const seasonId = activeSeasonIdOf(league);

  const [rawMembers, standings, finalizedScores, matchups] = await Promise.all([
    prisma.leagueMember.findMany({
      // Removed managers keep their rows but no longer have a team on the ladder.
      where: { leagueId, isActive: true },
      select: {
        id: true,
        teamName: true,
        teamLogoUrl: true,
        ...TEAM_SYMBOL_FRAMING_SELECT,
        draftSlot: true,
        isActive: true,
        status: true,
      },
    }),
    prisma.leagueStanding.findMany({ where: { leagueId, seasonId } }),
    prisma.leagueMatchupScore.findMany({
      where: {
        leagueId,
        seasonId,
        status: 'FINAL',
        matchup: { fixtureVersion, phase: 'REGULAR' },
      },
      select: { memberId: true, categoriesJson: true },
    }),
    prisma.leagueMatchup.findMany({
      where: { leagueId, fixtureVersion },
      orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
      select: {
        round: true,
        phase: true,
        status: true,
        homeMemberId: true,
        awayMemberId: true,
        byeMemberId: true,
        homeCategoryWins: true,
        awayCategoryWins: true,
        drawnCategories: true,
        winnerMemberId: true,
      },
    }),
  ]);

  const members = rawMembers.filter(isActivePrismaMembership);

  const ladder = buildLeagueStandings({
    members,
    standings,
    tieBreakCategoryTotalByMemberId: aggregateFinalizedCategoryTotals(
      finalizedScores,
      rules.standingsTieBreakCategory
    ),
    tieBreakDirection: categoryDirections[rules.standingsTieBreakCategory],
  });

  return {
    ...buildStandingsHistory({
      ladder,
      matchups,
      finalsTeams: rules.finalsTeams,
      scoringMode: league.settings.scoringMode as LeagueScoringMode,
      categoryCount: categories.length,
    }),
    regularSeasonRounds: rules.regularSeasonRounds,
  };
}
