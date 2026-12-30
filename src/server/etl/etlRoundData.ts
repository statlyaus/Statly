import type { Prisma } from '@prisma/client';

import type {
  ETLMatch,
  ETLPlayerStats,
  ETLRoundMatchesResult,
  ETLRoundPlayerStatsResult,
} from '@/lib/etlIntegration';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';

import { aflMatchJoinKey } from './aflMatchJoinKey';
import { LISTED_AFL_MATCHES } from './listedAflMatches';

/**
 * Server-side reads of the ETL round data (AFL fixtures and player match stats) from PostgreSQL
 * (`AflMatch` and `PlayerMatchStat`, populated by `etl/processFixtureData.ts` and
 * `etl/processFootywireData.ts`).
 */

type AflMatchRecord = {
  matchUid: string;
  season: number;
  roundNumber: number;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  startTimeUtc: Date;
  status: string;
  confirmedByeTeamsJson: unknown;
  dataSource: string;
};

type PlayerMatchStatRecord = {
  matchUid: string;
  footywirePlayerUid: string;
  playerName: string;
  team: string;
  teamAbbr: string;
  season: number;
  roundNumber: number;
  dataSource: string;
  lastUpdatedAt: Date;
  statsJson: unknown;
};

function toEtlMatch(row: AflMatchRecord): ETLMatch {
  const confirmedByes = Array.isArray(row.confirmedByeTeamsJson)
    ? row.confirmedByeTeamsJson.filter((team): team is string => typeof team === 'string')
    : [];
  return {
    match_uid: row.matchUid,
    season: row.season,
    round_number: row.roundNumber,
    home_team: row.homeTeam,
    away_team: row.awayTeam,
    venue: row.venue,
    start_time_utc: row.startTimeUtc.toISOString(),
    status: row.status as ETLMatch['status'],
    confirmed_bye_teams: confirmedByes,
  };
}

function toEtlPlayerStats(row: PlayerMatchStatRecord): ETLPlayerStats {
  const stats =
    row.statsJson && typeof row.statsJson === 'object' && !Array.isArray(row.statsJson)
      ? (row.statsJson as ETLPlayerStats['stats'])
      : {};
  return {
    match_uid: row.matchUid,
    player_uid: row.footywirePlayerUid,
    player_name: row.playerName,
    team: row.team,
    // No Losers joins a player to his club's result by this abbreviation.
    team_abbr: row.teamAbbr,
    season: row.season,
    round_number: row.roundNumber,
    source: row.dataSource,
    last_seen_at: row.lastUpdatedAt.toISOString(),
    stats,
  };
}

export async function getRoundMatchesResult(
  season: number,
  round: number,
  client: Pick<Prisma.TransactionClient, 'aflMatch' | 'aflMatchResult'> = prisma
): Promise<ETLRoundMatchesResult> {
  try {
    const [rows, abandoned] = await Promise.all([
      client.aflMatch.findMany({
        // A match moved to another round leaves a row here that will never be played: counting it
        // would hold the fantasy round open.
        where: { season, roundNumber: round, ...LISTED_AFL_MATCHES },
        orderBy: [{ startTimeUtc: 'asc' }, { matchUid: 'asc' }],
      }),
      client.aflMatchResult.findMany({
        where: { season, round, status: 'ABANDONED', supersededById: null },
        select: { matchUid: true },
      }),
    ]);
    // A game recorded as abandoned (`npm run record-abandoned`, a reviewed operation) never gets a
    // Footywire match page, so the fixture keeps calling it scheduled or in progress. The stored
    // record says it is over: it reads as final, with no stats, so the round can finish.
    const abandonedKeys = new Set(abandoned.map((result) => aflMatchJoinKey(result.matchUid)));
    return {
      ok: true,
      matches: rows.map((row) => {
        const key = aflMatchJoinKey(row.matchUid);
        return key && abandonedKeys.has(key)
          ? { ...toEtlMatch(row), status: 'final' as const, abandoned: true }
          : toEtlMatch(row);
      }),
    };
  } catch (error) {
    logger.error(`Error fetching matches for ${season} R${round}`, { season, round, error });
    return { ok: false, error };
  }
}

export async function getRoundMatches(season: number, round: number): Promise<ETLMatch[]> {
  const result = await getRoundMatchesResult(season, round);
  if (!result.ok) {
    throw result.error instanceof Error
      ? result.error
      : new Error(`Failed to fetch AFL matches for ${season} R${round}`);
  }
  return result.matches;
}

export async function getRoundPlayerStatsResult(
  season: number,
  round: number,
  client: Pick<Prisma.TransactionClient, 'playerMatchStat'> = prisma
): Promise<ETLRoundPlayerStatsResult> {
  try {
    const rows = await client.playerMatchStat.findMany({
      where: { season, roundNumber: round },
      select: {
        matchUid: true,
        footywirePlayerUid: true,
        playerName: true,
        team: true,
        teamAbbr: true,
        season: true,
        roundNumber: true,
        dataSource: true,
        lastUpdatedAt: true,
        statsJson: true,
      },
    });
    return { ok: true, stats: rows.map(toEtlPlayerStats) };
  } catch (error) {
    logger.error(`Error fetching player stats for ${season} R${round}`, { season, round, error });
    return { ok: false, error };
  }
}

export type ETLLiveMatchDataResult =
  { ok: true; matches: ETLMatch[]; stats: ETLPlayerStats[] } | { ok: false; error: unknown };

/**
 * The matches in progress now and the player stats of those matches only, for the Match Centre.
 * One failed read fails the whole result: live matches are never shown beside stats that did not
 * load.
 */
export async function getLiveMatchDataResult(): Promise<ETLLiveMatchDataResult> {
  try {
    const matchRows = await prisma.aflMatch.findMany({
      where: { status: 'in_progress' },
      orderBy: [{ startTimeUtc: 'asc' }, { matchUid: 'asc' }],
    });
    const matches = matchRows.map(toEtlMatch);
    if (matches.length === 0) return { ok: true, matches, stats: [] };

    const statRows = await prisma.playerMatchStat.findMany({
      where: {
        matchUid: { in: matches.map((match) => match.match_uid) },
      },
      select: {
        matchUid: true,
        footywirePlayerUid: true,
        playerId: true,
        playerName: true,
        team: true,
        teamAbbr: true,
        season: true,
        roundNumber: true,
        dataSource: true,
        lastUpdatedAt: true,
        statsJson: true,
      },
    });
    return {
      ok: true,
      matches,
      stats: statRows.map((row) => ({ ...toEtlPlayerStats(row), player_id: row.playerId })),
    };
  } catch (error) {
    logger.error('Error fetching live match data', { error });
    return { ok: false, error };
  }
}
