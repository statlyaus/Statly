import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { activeSeasonIdOf } from '@/server/leagues/activeSeason';
import type { LeagueScoringMode } from '@/server/leagues/scoringTypes';

import { loadDepartedFinalists } from './departedFinalists';
import { DRAFT_STARTED_SELECT } from './draftStarted';
import { loadFrozenFinalsSeeds } from './finalsSeeds';
import { leagueJoinStatus, leagueMaxTeams } from './joinStatus';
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

/** A place on the ladder that no team has taken yet. */
export interface OpenLadderSpot {
  /** An imported team that holds the spot until its manager claims it. */
  teamName: string | null;
}

export interface LeagueStandingsHistory extends StandingsHistory {
  /** The places still to fill, up to the league size, while new teams can join. */
  openSpots?: OpenLadderSpot[];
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
    include: {
      settings: true,
      drafts: { ...ACTIVE_SEASON_DRAFT, select: DRAFT_STARTED_SELECT },
      migrationSlots: {
        where: { status: 'UNCLAIMED' },
        orderBy: [{ prevFinishRank: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: { teamName: true },
      },
      _count: { select: { seasons: true } },
    },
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

  const canJoin =
    leagueJoinStatus({
      draft: activeSeasonDraftOf(league),
      settings: league.settings,
      activeMemberCount: ladder.length,
    }) === 'open';
  const openSpots: OpenLadderSpot[] = canJoin
    ? Array.from({ length: leagueMaxTeams(league.settings) - ladder.length }, (_, index) => ({
        teamName: league.migrationSlots[index]?.teamName ?? null,
      }))
    : [];

  return {
    ...buildStandingsHistory({
      ladder,
      matchups,
      finalsTeams: rules.finalsTeams,
      scoringMode: rules.scoringMode,
      categoryCount: rules.categories.length,
    }),
    // The finals line sits where it will be once the league is full.
    finalsTeams: Math.min(Math.max(0, rules.finalsTeams), ladder.length + openSpots.length),
    openSpots,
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
      ...overlayLiveMatchups(history, current.round, live, model.categories.length),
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
