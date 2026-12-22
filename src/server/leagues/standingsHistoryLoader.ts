import { prisma } from '@/lib/prisma';
import { activeSeasonIdOf, currentFixtureMatchupWhere } from '@/server/leagues/activeSeason';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { normalizeCompetitionRules } from '@/server/leagues/competitionRules';
import { parseLeagueCategories } from '@/server/leagues/defaultLineups';
import { aggregateFinalizedCategoryTotals } from '@/server/leagues/matchupReadModel';
import type { LeagueScoringMode } from '@/server/leagues/scoringTypes';
import { buildLeagueStandings } from '@/server/leagues/standingsReadModel';

import { buildStandingsHistory, type StandingsHistory } from './standingsHistory';
import { TEAM_SYMBOL_FRAMING_SELECT } from '@/lib/teamSymbol';

export interface StandingsFinalsMatchup {
  id: string;
  round: number;
  bracketKey: string | null;
  status: string;
  homeMemberId: string | null;
  awayMemberId: string | null;
  homeTeamName: string | null;
  awayTeamName: string | null;
  homeCategoryWins: number;
  awayCategoryWins: number;
  drawnCategories: number;
  winnerMemberId: string | null;
}

export interface LeagueStandingsHistory extends StandingsHistory {
  regularSeasonRounds: number;
  scoringMode?: LeagueScoringMode;
  finalsMatchups?: StandingsFinalsMatchup[];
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
      where: currentFixtureMatchupWhere({ leagueId, seasonId, fixtureVersion }),
      orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        round: true,
        phase: true,
        bracketKey: true,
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
  const teamNameByMemberId = new Map(members.map((member) => [member.id, member.teamName]));
  const finalsMatchups: StandingsFinalsMatchup[] = matchups
    .filter((matchup) => matchup.phase === 'FINALS')
    .map((matchup) => ({
      id: matchup.id,
      round: matchup.round,
      bracketKey: matchup.bracketKey ?? null,
      status: matchup.status,
      homeMemberId: matchup.homeMemberId,
      awayMemberId: matchup.awayMemberId,
      homeTeamName: matchup.homeMemberId
        ? (teamNameByMemberId.get(matchup.homeMemberId) ?? null)
        : null,
      awayTeamName: matchup.awayMemberId
        ? (teamNameByMemberId.get(matchup.awayMemberId) ?? null)
        : null,
      homeCategoryWins: matchup.homeCategoryWins,
      awayCategoryWins: matchup.awayCategoryWins,
      drawnCategories: matchup.drawnCategories,
      winnerMemberId: matchup.winnerMemberId,
    }));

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
    scoringMode: league.settings.scoringMode as LeagueScoringMode,
    finalsMatchups,
  };
}
