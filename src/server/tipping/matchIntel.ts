/**
 * Derives AFL match intelligence (ladder position, recent 5-game form, head-to-head history, and
 * home venue record) purely from Statly's stored `AflMatch` and `AflMatchResult` rows.
 *
 * When the current tipping season has no final results yet (e.g. pre-season / Round 1), ladder
 * rankings cleanly fall back to the previous season's final standings with `ladderSeason` labelled
 * so tipsters still get real, honest context before the first bounce.
 */
import type { PrismaClient } from '@prisma/client';

import { getTeamName } from '@/lib/teamLogos';
import { prisma } from '@/lib/prisma';
import { aflMatchJoinKey } from '@/server/etl/aflMatchJoinKey';
import { LISTED_AFL_MATCHES } from '@/server/etl/listedAflMatches';

import { countedRounds } from './gauntletRules';

export interface HistoricalMatchResult {
  readonly season: number;
  readonly round: number;
  readonly matchUid: string;
  readonly homeClub: string;
  readonly awayClub: string;
  readonly homePoints: number | null;
  readonly awayPoints: number | null;
  readonly status: 'FINAL' | 'ABANDONED';
  readonly venue?: string | null;
  /** The week of a finals match, from 1, where the season's fixture shows it; else null. */
  readonly finalsWeek?: number | null;
}

export interface TeamFormPip {
  readonly result: 'W' | 'L' | 'D';
  readonly opponent: string;
  readonly margin: number;
  readonly season: number;
  readonly round: number;
}

export interface TeamLadderStanding {
  readonly club: string;
  readonly rank: number;
  readonly played: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
  /** Four for a win and two for a draw. */
  readonly premiershipPoints: number;
  readonly percentage: number;
  readonly ladderSeason: number;
}

export interface MatchH2hSummary {
  readonly homeWins: number;
  readonly awayWins: number;
  readonly draws: number;
  readonly total: number;
  readonly lastMeeting: {
    readonly season: number;
    readonly round: number;
    readonly winner: string | null;
    readonly margin: number;
    readonly homePoints: number;
    readonly awayPoints: number;
  } | null;
}

export interface TeamVenueRecord {
  readonly venue: string;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly played: number;
}

export interface MatchIntel {
  readonly homeLadder: TeamLadderStanding | null;
  readonly awayLadder: TeamLadderStanding | null;
  readonly homeForm: readonly TeamFormPip[];
  readonly awayForm: readonly TeamFormPip[];
  readonly h2h: MatchH2hSummary | null;
  readonly homeVenueRecord: TeamVenueRecord | null;
}

function canonicalClub(club: string): string {
  return getTeamName(club) || club.trim();
}

function canonicalVenue(venue: string | null | undefined): string {
  return (venue ?? '').trim().toLowerCase().replaceAll('.', '').replace(/\s+/g, ' ');
}

export interface CompletedGame {
  readonly season: number;
  readonly round: number;
  readonly matchUid: string;
  readonly homeClub: string;
  readonly awayClub: string;
  readonly homePoints: number;
  readonly awayPoints: number;
  /** As the fixture lists it, or null where the fixture has no such match. */
  readonly venue: string | null;
  readonly venueKey: string;
  /** The week of the finals, from 1, or null for a match that counts on the ladder. */
  readonly finalsWeek: number | null;
}

/** Rounds in a home-and-away season, for a season with no fixture to count them from. */
const USUAL_ROUNDS = 24;
const weekAfter = (round: number, lastRound = USUAL_ROUNDS) =>
  round > lastRound ? round - lastRound : null;

export function toCompletedGames(rows: readonly HistoricalMatchResult[]): CompletedGame[] {
  const games: CompletedGame[] = [];
  for (const row of rows) {
    if (row.status !== 'FINAL' || row.homePoints === null || row.awayPoints === null) continue;
    games.push({
      season: row.season,
      round: row.round,
      matchUid: row.matchUid,
      homeClub: canonicalClub(row.homeClub),
      awayClub: canonicalClub(row.awayClub),
      homePoints: row.homePoints,
      awayPoints: row.awayPoints,
      venue: row.venue ?? null,
      venueKey: canonicalVenue(row.venue),
      finalsWeek: row.finalsWeek === undefined ? weekAfter(row.round) : row.finalsWeek,
    });
  }
  games.sort(
    (a, b) => a.season - b.season || a.round - b.round || a.matchUid.localeCompare(b.matchUid)
  );
  return games;
}

export function computeLadderStandings(
  games: readonly CompletedGame[],
  targetSeason: number
): Map<string, TeamLadderStanding> {
  const currentSeasonGames = games.filter((g) => g.season === targetSeason);
  const ladderSeason =
    currentSeasonGames.length > 0
      ? targetSeason
      : games.reduce((max, g) => (g.season < targetSeason ? Math.max(max, g.season) : max), 0);
  if (ladderSeason === 0) return new Map();

  // The ladder counts home-and-away matches if there are any, else every match in that season.
  const seasonGames = games.filter((g) => g.season === ladderSeason);
  const hAndA = seasonGames.filter((g) => g.finalsWeek === null);
  const pool = hAndA.length > 0 ? hAndA : seasonGames;

  const stats = new Map<
    string,
    {
      club: string;
      played: number;
      wins: number;
      losses: number;
      draws: number;
      pointsFor: number;
      pointsAgainst: number;
    }
  >();

  const ensure = (club: string) => {
    let entry = stats.get(club);
    if (!entry) {
      entry = { club, played: 0, wins: 0, losses: 0, draws: 0, pointsFor: 0, pointsAgainst: 0 };
      stats.set(club, entry);
    }
    return entry;
  };

  for (const game of pool) {
    const home = ensure(game.homeClub);
    const away = ensure(game.awayClub);
    home.played += 1;
    away.played += 1;
    home.pointsFor += game.homePoints;
    home.pointsAgainst += game.awayPoints;
    away.pointsFor += game.awayPoints;
    away.pointsAgainst += game.homePoints;

    if (game.homePoints > game.awayPoints) {
      home.wins += 1;
      away.losses += 1;
    } else if (game.awayPoints > game.homePoints) {
      away.wins += 1;
      home.losses += 1;
    } else {
      home.draws += 1;
      away.draws += 1;
    }
  }

  const ranked = [...stats.values()]
    .map((entry) => ({
      ...entry,
      premiershipPoints: entry.wins * 4 + entry.draws * 2,
      percentage: entry.pointsAgainst > 0 ? (entry.pointsFor / entry.pointsAgainst) * 100 : 100,
    }))
    .sort(
      (a, b) =>
        b.premiershipPoints - a.premiershipPoints ||
        b.percentage - a.percentage ||
        a.club.localeCompare(b.club, 'en-AU')
    );

  const map = new Map<string, TeamLadderStanding>();
  ranked.forEach((entry, index) => {
    map.set(entry.club, {
      club: entry.club,
      rank: index + 1,
      played: entry.played,
      wins: entry.wins,
      losses: entry.losses,
      draws: entry.draws,
      pointsFor: entry.pointsFor,
      pointsAgainst: entry.pointsAgainst,
      premiershipPoints: entry.premiershipPoints,
      // Rounded only once the clubs are ranked: clubs can be level to one decimal place.
      percentage: Number(entry.percentage.toFixed(1)),
      ladderSeason,
    });
  });
  return map;
}

export function buildRoundMatchIntel(input: {
  readonly season: number;
  readonly matches: readonly {
    readonly matchUid: string;
    readonly homeTeam: string;
    readonly awayTeam: string;
    readonly venue: string;
  }[];
  readonly history: readonly HistoricalMatchResult[];
}): Map<string, MatchIntel> {
  const games = toCompletedGames(input.history);
  const ladder = computeLadderStandings(games, input.season);

  // Index games per club in chronological order for O(1) recent-form lookups.
  const gamesByClub = new Map<string, CompletedGame[]>();
  for (const game of games) {
    const homeList = gamesByClub.get(game.homeClub) ?? [];
    homeList.push(game);
    gamesByClub.set(game.homeClub, homeList);

    const awayList = gamesByClub.get(game.awayClub) ?? [];
    awayList.push(game);
    gamesByClub.set(game.awayClub, awayList);
  }

  const recentFormFor = (club: string): TeamFormPip[] => {
    const list = gamesByClub.get(club) ?? [];
    return list.slice(-5).map((game) => {
      const isHome = game.homeClub === club;
      const myPts = isHome ? game.homePoints : game.awayPoints;
      const oppPts = isHome ? game.awayPoints : game.homePoints;
      const opponent = isHome ? game.awayClub : game.homeClub;
      const result: 'W' | 'L' | 'D' = myPts > oppPts ? 'W' : myPts < oppPts ? 'L' : 'D';
      return {
        result,
        opponent,
        margin: Math.abs(myPts - oppPts),
        season: game.season,
        round: game.round,
      };
    });
  };

  const result = new Map<string, MatchIntel>();
  for (const match of input.matches) {
    const home = canonicalClub(match.homeTeam);
    const away = canonicalClub(match.awayTeam);
    const venueKey = canonicalVenue(match.venue);

    // Exclude the match itself when computing pre-match intel if it already has a final result.
    const homeGames = (gamesByClub.get(home) ?? []).filter((g) => g.matchUid !== match.matchUid);
    const meetings = homeGames.filter((g) => g.homeClub === away || g.awayClub === away).slice(-5);

    let h2h: MatchH2hSummary | null = null;
    if (meetings.length > 0) {
      let homeWins = 0;
      let awayWins = 0;
      let draws = 0;
      for (const meeting of meetings) {
        if (meeting.homePoints === meeting.awayPoints) {
          draws += 1;
        } else {
          const winner =
            meeting.homePoints > meeting.awayPoints ? meeting.homeClub : meeting.awayClub;
          if (winner === home) homeWins += 1;
          else awayWins += 1;
        }
      }
      const last = meetings[meetings.length - 1]!;
      const lastWinner =
        last.homePoints === last.awayPoints
          ? null
          : last.homePoints > last.awayPoints
            ? last.homeClub
            : last.awayClub;
      h2h = {
        homeWins,
        awayWins,
        draws,
        total: meetings.length,
        lastMeeting: {
          season: last.season,
          round: last.round,
          winner: lastWinner,
          margin: Math.abs(last.homePoints - last.awayPoints),
          homePoints: last.homePoints,
          awayPoints: last.awayPoints,
        },
      };
    }

    let homeVenueRecord: TeamVenueRecord | null = null;
    if (venueKey) {
      const venueGames = homeGames.filter((g) => g.venueKey === venueKey).slice(-12);
      if (venueGames.length > 0) {
        let wins = 0;
        let losses = 0;
        let draws = 0;
        for (const vg of venueGames) {
          const myPts = vg.homeClub === home ? vg.homePoints : vg.awayPoints;
          const oppPts = vg.homeClub === home ? vg.awayPoints : vg.homePoints;
          if (myPts > oppPts) wins += 1;
          else if (myPts < oppPts) losses += 1;
          else draws += 1;
        }
        homeVenueRecord = {
          venue: match.venue,
          wins,
          losses,
          draws,
          played: venueGames.length,
        };
      }
    }

    result.set(match.matchUid, {
      homeLadder: ladder.get(home) ?? null,
      awayLadder: ladder.get(away) ?? null,
      homeForm: recentFormFor(home),
      awayForm: recentFormFor(away),
      h2h,
      homeVenueRecord,
    });
  }

  return result;
}

export async function loadRoundMatchIntel(
  input: {
    readonly season: number;
    readonly matches: readonly {
      readonly matchUid: string;
      readonly homeTeam: string;
      readonly awayTeam: string;
      readonly venue: string;
    }[];
  },
  client: Pick<PrismaClient, 'aflMatch' | 'aflMatchResult'> = prisma
): Promise<Map<string, MatchIntel>> {
  if (input.matches.length === 0) return new Map();
  const history = await loadMatchHistory(input.season, client);
  return buildRoundMatchIntel({ season: input.season, matches: input.matches, history });
}

/** Every finished match of a season and the two before it, with its venue. */
export async function loadMatchHistory(
  season: number,
  client: Pick<PrismaClient, 'aflMatch' | 'aflMatchResult'> = prisma
): Promise<HistoricalMatchResult[]> {
  const seasons = [season, season - 1, season - 2].filter((s) => s >= 1897);
  const [results, fixtures] = await Promise.all([
    client.aflMatchResult.findMany({
      where: { season: { in: seasons }, supersededById: null, status: 'FINAL' },
      select: {
        season: true,
        round: true,
        matchUid: true,
        homeClub: true,
        awayClub: true,
        homePoints: true,
        awayPoints: true,
        status: true,
      },
    }),
    client.aflMatch.findMany({
      where: { season: { in: seasons }, ...LISTED_AFL_MATCHES },
      select: {
        season: true,
        roundNumber: true,
        matchUid: true,
        homeTeam: true,
        awayTeam: true,
        venue: true,
      },
    }),
  ]);
  // A result can name its clubs the other way round from the fixture, so the two join on a key.
  const listed = new Map(fixtures.map((f) => [aflMatchJoinKey(f.matchUid) ?? f.matchUid, f]));
  const lastRound = new Map(
    seasons.map((year) => {
      const rows = fixtures.filter((f) => f.season === year);
      return [year, countedRounds(rows.map((f) => ({ ...f, round: f.roundNumber }))).at(-1)];
    })
  );
  return results.map((r) => {
    const match = listed.get(aflMatchJoinKey(r.matchUid) ?? r.matchUid);
    return {
      ...r,
      matchUid: match?.matchUid ?? r.matchUid,
      venue: match?.venue ?? null,
      finalsWeek: weekAfter(r.round, lastRound.get(r.season)),
    };
  });
}
