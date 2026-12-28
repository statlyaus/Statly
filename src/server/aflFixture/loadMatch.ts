import type { PrismaClient } from '@prisma/client';

import { clubFixtureSlug } from '@/components/aflFixture/fixtureLinks';
import { roundTimesSet, type FixtureMatchView } from '@/lib/aflFixtureView';
import { matchStats, type MatchStats } from '@/lib/aflMatchStats';
import { NO_TIMELINE, type ScoreTimeline } from '@/lib/aflScoreTimeline';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getTeamAbbreviation, getTeamName } from '@/lib/teamLogos';
import {
  currentTippingSeason,
  loadSeasonFixture,
  type TippingFixtureRow,
} from '@/server/tipping/fixture';
import { finalsWeekOf } from '@/server/tipping/gauntletRules';
import {
  computeLadderStandings,
  loadMatchHistory,
  toCompletedGames,
  type CompletedGame,
  type TeamLadderStanding,
} from '@/server/tipping/matchIntel';

import { scoresFor, type FixtureClient } from './loadFixture';
import { loadScoreTimeline } from './loadScoreTimeline';

type MatchClient = FixtureClient & Pick<PrismaClient, 'playerMatchStat' | 'aflLiveScoreChange'>;

/** A finished match. Its venue is null, and it has no page, when the fixture does not list it. */
export interface PastMatch {
  readonly matchUid: string;
  readonly season: number;
  readonly round: number;
  readonly finalsWeek: number | null;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homePoints: number;
  readonly awayPoints: number;
  readonly venue: string | null;
}

export interface ClubRecord {
  readonly club: string;
  readonly standing: TeamLadderStanding | null;
  /** Up to five matches, the latest first. */
  readonly recent: readonly PastMatch[];
}

export interface MatchPageView {
  readonly season: number;
  readonly round: number;
  readonly finalsWeek: number | null;
  /** The season the fixture page is on, which lists no other season's rounds. */
  readonly currentSeason: number;
  readonly timesSet: boolean;
  readonly match: FixtureMatchView;
  /** Both clubs as they stood before this match. */
  readonly home: ClubRecord;
  readonly away: ClubRecord;
  /** Up to five earlier meetings in this season and the two before it, the latest first. */
  readonly meetings: readonly PastMatch[];
  readonly stats: MatchStats | null;
  readonly timeline: ScoreTimeline;
}

const LAST = 5;

const toPast = (game: CompletedGame): PastMatch => ({
  matchUid: game.matchUid,
  season: game.season,
  round: game.round,
  finalsWeek: game.finalsWeek,
  homeTeam: game.homeClub,
  awayTeam: game.awayClub,
  homePoints: game.homePoints,
  awayPoints: game.awayPoints,
  venue: game.venue,
});

const played = (game: CompletedGame, club: string) =>
  game.homeClub === club || game.awayClub === club;

const latest = (games: readonly CompletedGame[]) => games.slice(-LAST).reverse().map(toPast);

const timesSet = (fixture: readonly TippingFixtureRow[], round: number) =>
  roundTimesSet(
    fixture.filter((match) => match.round === round).map((match) => match.startTimeUtc)
  );

/** Team stats are extra: if they cannot be read, the rest of the page still shows. */
async function loadStats(
  match: TippingFixtureRow,
  client: MatchClient
): Promise<MatchStats | null> {
  try {
    const rows = await client.playerMatchStat.findMany({
      where: { matchUid: match.matchUid },
      orderBy: { playerName: 'asc' },
      select: { playerName: true, team: true, statsJson: true },
    });
    return matchStats(
      rows.map((row) => ({
        playerName: row.playerName,
        teamAbbr: getTeamAbbreviation(row.team),
        stats: row.statsJson,
      })),
      getTeamAbbreviation(match.homeTeam),
      getTeamAbbreviation(match.awayTeam)
    );
  } catch (error) {
    logger.error('AFL match stats could not be read', error as Error);
    return null;
  }
}

/** The graph is extra too. */
async function loadTimeline(matchUid: string, client: MatchClient): Promise<ScoreTimeline> {
  try {
    return await loadScoreTimeline(matchUid, client);
  } catch (error) {
    logger.error('An AFL score graph could not be read', error as Error);
    return NO_TIMELINE;
  }
}

/** One match with what came before it. Null when the AFL lists no such match. */
export async function loadMatchPage(
  matchUid: string,
  now: Date = new Date(),
  client: MatchClient = prisma
): Promise<MatchPageView | null> {
  const season = Number(matchUid.slice(0, 4));
  const fixture = await loadSeasonFixture(season, client);
  const row = fixture.find((match) => match.matchUid === matchUid);
  if (!row) return null;
  const [scores, history, stats, currentSeason, timeline] = await Promise.all([
    scoresFor([row], season, now, client),
    loadMatchHistory(season, client),
    loadStats(row, client),
    currentTippingSeason(now, client),
    loadTimeline(matchUid, client),
  ]);
  const before = toCompletedGames(history).filter(
    (game) => game.season < season || (game.season === season && game.round < row.round)
  );
  const ladder = computeLadderStandings(before, season);
  const record = (team: string): ClubRecord => {
    const club = getTeamName(team);
    return {
      club: team,
      standing: ladder.get(club) ?? null,
      recent: latest(before.filter((game) => played(game, club))),
    };
  };
  const [home, away] = [getTeamName(row.homeTeam), getTeamName(row.awayTeam)];
  const { homeTeam, awayTeam, venue, startTimeUtc } = row;
  return {
    season,
    round: row.round,
    finalsWeek: finalsWeekOf(fixture, row.round),
    currentSeason,
    timesSet: timesSet(fixture, row.round),
    match: {
      matchUid,
      homeTeam,
      awayTeam,
      venue,
      startTimeUtc: startTimeUtc.toISOString(),
      score: scores.get(matchUid) ?? null,
    },
    home: record(homeTeam),
    away: record(awayTeam),
    meetings: latest(before.filter((game) => played(game, home) && played(game, away))),
    stats,
    timeline,
  };
}

/** One match for its calendar file. Null when the AFL lists no such match, or its time is not set. */
export async function loadMatchCalendar(matchUid: string): Promise<TippingFixtureRow | null> {
  const fixture = await loadSeasonFixture(Number(matchUid.slice(0, 4)));
  const row = fixture.find((match) => match.matchUid === matchUid);
  return row && timesSet(fixture, row.round) ? row : null;
}

export interface ClubSeasonMatch extends FixtureMatchView {
  readonly round: number;
  readonly finalsWeek: number | null;
  readonly timesSet: boolean;
  readonly lastUpdatedAt: Date;
}

export interface ClubSeasonView {
  readonly season: number;
  readonly club: string;
  readonly matches: readonly ClubSeasonMatch[];
}

/** A club's matches in the current season, or the next one in the off-season. Null for no such club. */
export async function loadClubSeason(
  slug: string,
  now: Date = new Date(),
  client: FixtureClient = prisma
): Promise<ClubSeasonView | null> {
  const season = await currentTippingSeason(now, client);
  const fixture = await loadSeasonFixture(season, client);
  const club = fixture
    .flatMap((match) => [match.homeTeam, match.awayTeam])
    .find((team) => clubFixtureSlug(team) === slug);
  if (!club) return null;
  const own = fixture.filter((match) => match.homeTeam === club || match.awayTeam === club);
  const scores = await scoresFor(own, season, now, client);
  return {
    season,
    club,
    matches: own.map((match) => ({
      matchUid: match.matchUid,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      venue: match.venue,
      startTimeUtc: match.startTimeUtc.toISOString(),
      score: scores.get(match.matchUid) ?? null,
      round: match.round,
      finalsWeek: finalsWeekOf(fixture, match.round),
      timesSet: timesSet(fixture, match.round),
      lastUpdatedAt: match.lastUpdatedAt,
    })),
  };
}

export interface LadderRow extends TeamLadderStanding {
  /** Up to five results from this ladder's matches, the latest last. */
  readonly form: readonly ('W' | 'L' | 'D')[];
}

export interface LadderView {
  /** The season the fixture is on, which has no ladder until its first result. */
  readonly currentSeason: number;
  readonly ladderSeason: number;
  readonly rows: readonly LadderRow[];
}

/** The current season's ladder, or the last season's until there is a result. Null with no results. */
export async function loadLadder(
  now: Date = new Date(),
  client: FixtureClient = prisma
): Promise<LadderView | null> {
  const currentSeason = await currentTippingSeason(now, client);
  const [history, fixture] = await Promise.all([
    loadMatchHistory(currentSeason, client),
    loadSeasonFixture(currentSeason, client),
  ]);
  const games = toCompletedGames(history);
  const standings = [...computeLadderStandings(games, currentSeason).values()];
  const ladderSeason = standings.at(0)?.ladderSeason;
  if (ladderSeason === undefined) return null;
  // In Round 1 the clubs still to play sit under the ones that have.
  const ranked = new Set(standings.map(({ club }) => club));
  const waiting =
    ladderSeason === currentSeason
      ? [...new Set(fixture.flatMap((match) => [match.homeTeam, match.awayTeam]).map(getTeamName))]
          .filter((club) => !ranked.has(club))
          .sort((a, b) => a.localeCompare(b, 'en-AU'))
      : [];
  const rows = [
    ...standings,
    ...waiting.map((club, index) => ({
      club,
      rank: standings.length + index + 1,
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      premiershipPoints: 0,
      percentage: 0,
      ladderSeason,
    })),
  ];
  return {
    currentSeason,
    ladderSeason,
    rows: rows.map((row) => ({
      ...row,
      form: games
        .filter((game) => game.season === ladderSeason && played(game, row.club))
        .slice(0, row.played)
        .slice(-LAST)
        .map((game) => {
          const margin =
            (game.homePoints - game.awayPoints) * (game.homeClub === row.club ? 1 : -1);
          return margin > 0 ? 'W' : margin < 0 ? 'L' : 'D';
        }),
    })),
  };
}
