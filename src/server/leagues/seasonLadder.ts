import type { Prisma } from '@prisma/client';

import { TEAM_SYMBOL_FRAMING_SELECT } from '@/lib/teamSymbol';

import { currentFixtureMatchupWhere } from './activeSeason';
import { isActivePrismaMembership } from './activeMembership';
import { normalizeCategoryDirections } from './categoryDirections';
import { normalizeCompetitionRules } from './competitionRules';
import { parseLeagueCategories } from './defaultLineups';
import { loadFinalizedCategoryTotals } from './matchupReadModel';
import type { LeagueScoringMode } from './scoringTypes';
import { buildLeagueStandings } from './standingsReadModel';
import { calculateStandingsRows } from './standingsService';

/** The league settings that decide the ladder and the finals, normalised. */
export function seasonRulesOf(league: {
  categoriesJson: unknown;
  settings: {
    competitionRulesJson: unknown;
    competitionRulesVersion: number;
    categoryDirectionsJson: unknown;
    scoringMode: LeagueScoringMode;
  };
}) {
  const categories = parseLeagueCategories(league.categoriesJson);
  const { standingsTieBreakCategory, finalsTeams, regularSeasonRounds } = normalizeCompetitionRules(
    league.settings.competitionRulesJson,
    categories[0] ?? 'goals'
  );
  return {
    categories,
    categoryDirections: normalizeCategoryDirections(
      categories,
      league.settings.categoryDirectionsJson
    ),
    standingsTieBreakCategory,
    finalsTeams,
    regularSeasonRounds,
    scoringMode: league.settings.scoringMode,
    fixtureVersion: league.settings.competitionRulesVersion,
  };
}

export interface SeasonLadderInput {
  leagueId: string;
  seasonId: string;
  rules: ReturnType<typeof seasonRulesOf>;
  /**
   * `ACTIVE`: the teams in the league now, from their stored ladder rows, for the live ladder.
   * `PLAYED`: every team that played the season, counted from its final regular scores. A team keeps
   * playing its fixtures after its manager leaves, but scoring stops updating its ladder row, and a
   * rebuild deletes it.
   */
  teams: 'ACTIVE' | 'PLAYED';
}

/**
 * A season's ladder in its official order, and that season's matchups. The live Standings page and the
 * result frozen when a season ends both come from here, so they rank the same way.
 */
export async function loadSeasonLadder(client: Prisma.TransactionClient, input: SeasonLadderInput) {
  const { leagueId, seasonId, rules, teams } = input;
  const { fixtureVersion, standingsTieBreakCategory } = rules;
  const regularScores = {
    leagueId,
    seasonId,
    status: 'FINAL',
    matchup: { fixtureVersion, phase: 'REGULAR' },
  } satisfies Prisma.LeagueMatchupScoreWhereInput;
  const [memberRows, storedStandings, tieBreakTotals, playedScores, matchups] = await Promise.all([
    client.leagueMember.findMany({
      // Removed managers keep their rows but no longer have a team on the live ladder.
      where:
        teams === 'ACTIVE'
          ? { leagueId, isActive: true }
          : {
              leagueId,
              OR: [
                { standings: { some: { seasonId } } },
                { matchupScores: { some: regularScores } },
              ],
            },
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
    client.leagueStanding.findMany({ where: { leagueId, seasonId } }),
    loadFinalizedCategoryTotals(client, [
      { leagueId, seasonId, fixtureVersion, category: standingsTieBreakCategory },
    ]),
    teams === 'ACTIVE'
      ? []
      : client.leagueMatchupScore.findMany({
          where: regularScores,
          select: {
            matchupId: true,
            memberId: true,
            categoryWins: true,
            categoryLosses: true,
            categoryDraws: true,
            pointsFor: true,
            pointsAgainst: true,
            matchupWin: true,
            matchupLoss: true,
            matchupDraw: true,
          },
        }),
    client.leagueMatchup.findMany({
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
        finalizedAt: true,
      },
    }),
  ]);

  const members = teams === 'ACTIVE' ? memberRows.filter(isActivePrismaMembership) : memberRows;
  const standings =
    teams === 'ACTIVE'
      ? storedStandings
      : calculateStandingsRows({
          scoringMode: rules.scoringMode,
          memberIds: members.map((member) => member.id),
          finalizedScores: playedScores,
        }).map((row) => ({ id: `calculated-${row.memberId}`, ...row }));
  return {
    members,
    ladder: buildLeagueStandings({
      members,
      standings,
      tieBreakCategoryTotalByMemberId: tieBreakTotals,
      tieBreakDirection: rules.categoryDirections[standingsTieBreakCategory],
    }),
    matchups,
    grandFinal: matchups.find((matchup) => matchup.bracketKey === 'GF') ?? null,
  };
}
