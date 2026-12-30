import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { activeSeasonIdOf } from '@/server/leagues/activeSeason';
import type { LeagueScoringMode } from '@/server/leagues/scoringTypes';

import { loadDepartedFinalists } from './departedFinalists';
import { loadFrozenFinalsSeeds } from './finalsSeeds';
import {
  FALLBACK_TEAM_NAME,
  isDrawnGrandFinal,
  resolveGrandFinalChampion,
  type SeasonChampion,
} from './seasonChampion';
import { loadCurrentCompetitionRound } from './lineupService';
import { loadLeagueMatchupReadModel } from './matchupReadModel';
import { loadSeasonLadder, seasonRulesOf } from './seasonLadder';
import {
  buildStandingsHistory,
  overlayLiveMatchups,
  type StandingsHistory,
} from './standingsHistory';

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
  /** Once the Grand Final is final: who won it, or that it was drawn and no one can be named. */
  champion?: SeasonChampion | null;
  /** Whether the league has a season before this one, for the Past seasons tab. */
  hasPastSeasons?: boolean;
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
    include: { settings: true, _count: { select: { seasons: true } } },
  });
  if (!league?.settings) return null;

  const rules = seasonRulesOf({ ...league, settings: league.settings });
  const { members, ladder, matchups, grandFinal } = await loadSeasonLadder(prisma, {
    leagueId,
    seasonId: activeSeasonIdOf(league),
    rules,
    teams: 'ACTIVE',
  });
  const teamNameByMemberId = new Map(members.map((member) => [member.id, member.teamName]));
  // A finalist who has left the league keeps their place, under the name Past seasons shows.
  const departedFinalistIds = matchups
    .filter((matchup) => matchup.phase === 'FINALS')
    .flatMap((matchup) => [matchup.homeMemberId, matchup.awayMemberId])
    .filter((id): id is string => id !== null && !teamNameByMemberId.has(id));
  if (departedFinalistIds.length > 0) {
    const departed = await prisma.leagueMember.findMany({
      where: { leagueId, id: { in: departedFinalistIds } },
      select: { id: true, teamName: true },
    });
    for (const { id, teamName } of departed) teamNameByMemberId.set(id, teamName);
  }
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
        ? (teamNameByMemberId.get(matchup.homeMemberId) ?? FALLBACK_TEAM_NAME)
        : null,
      awayTeamName: matchup.awayMemberId
        ? (teamNameByMemberId.get(matchup.awayMemberId) ?? FALLBACK_TEAM_NAME)
        : null,
      homeCategoryWins: matchup.homeCategoryWins,
      awayCategoryWins: matchup.awayCategoryWins,
      drawnCategories: matchup.drawnCategories,
      winnerMemberId: matchup.winnerMemberId,
    }));

  const champion =
    grandFinal?.status === 'FINAL'
      ? resolveGrandFinalChampion(
          grandFinal,
          isDrawnGrandFinal(grandFinal)
            ? await loadFrozenFinalsSeeds(prisma, leagueId, rules.fixtureVersion)
            : null,
          (await loadDepartedFinalists(prisma, leagueId, [grandFinal])).get(grandFinal.id)
        )
      : null;

  return {
    ...buildStandingsHistory({
      ladder,
      matchups,
      finalsTeams: rules.finalsTeams,
      scoringMode: rules.scoringMode,
      categoryCount: rules.categories.length,
    }),
    regularSeasonRounds: rules.regularSeasonRounds,
    scoringMode: rules.scoringMode,
    finalsMatchups,
    champion,
    hasPastSeasons: league._count.seasons > 1,
  };
}

/**
 * The history with the current round's live scores, from the read model the Match Centre uses. The
 * scores are display only (see `overlayLiveMatchups`), so when they cannot be read the ladder still
 * loads without them.
 */
export async function withLiveScores(
  history: LeagueStandingsHistory,
  { leagueId, userId, now = new Date() }: { leagueId: string; userId: string; now?: Date }
): Promise<LeagueStandingsHistory> {
  try {
    const current = await loadCurrentCompetitionRound(leagueId, now);
    if (!current?.startsAt || current.startsAt > now) return history;
    const stored = history.rounds.find((entry) => entry.round === current.round);
    if (!stored || stored.status === 'FINAL') return history;

    const model = await loadLeagueMatchupReadModel({
      leagueId,
      userId,
      round: current.round,
      canManage: false,
    });
    if (model?.round !== current.round) return history;
    const live = model.leagueMatchups.filter((matchup) => matchup.status === 'LIVE');
    const liveById = new Map(live.map((matchup) => [matchup.id, matchup]));
    return {
      ...overlayLiveMatchups(history, current.round, live),
      finalsMatchups: history.finalsMatchups?.map((matchup) => {
        const score = liveById.get(matchup.id);
        return score
          ? {
              ...matchup,
              status: score.status,
              homeCategoryWins: score.home.categoryWins,
              awayCategoryWins: score.away.categoryWins,
            }
          : matchup;
      }),
    };
  } catch (error) {
    logger.warn('Live scores unavailable for standings', { leagueId, error });
    return history;
  }
}
