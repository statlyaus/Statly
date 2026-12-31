import 'server-only';

import type { ETLMatch, ETLPlayerStats } from '@/lib/etlIntegration';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { AFL_STATS_PROVIDER } from '@/server/players/aflIdentity';

import type { RawRoundMatch } from './liveStatsAdapter';

/** One player of `AflLiveStats.playersJson`, as `PlayerLine` in etl/liveStats.ts writes it. */
interface StoredLine {
  aflPlayerId: string;
  name: string;
  team: string;
  teamAbbr: string;
  stats: ETLPlayerStats['stats'];
}

/** A round's player stats from the AFL (`AflLiveStats`), in the shape of the Footywire rows. */
export interface LiveRoundStats {
  stats: Array<ETLPlayerStats & { live: true }>;
  /** Reviewed `afl` links of those rows: AFL player id to Statly player id. */
  playerIdByAflId: ReadonlyMap<string, string>;
}

export const NO_LIVE_STATS: LiveRoundStats = { stats: [], playerIdByAflId: new Map() };

/**
 * The live stats of the matches that have none from Footywire yet. For display: whoever scores a
 * round must not ask for these, and they are kept out of the round data that scoring shares. A match put
 * back to a later start, or abandoned, has none. A fault here is logged and gives none, so it can never
 * take the final numbers down with it.
 */
export async function readLiveRoundStats(
  matches: readonly ETLMatch[],
  finalStats: readonly ETLPlayerStats[]
): Promise<LiveRoundStats> {
  const matchUidsWithStats = new Set(finalStats.map((row) => row.match_uid));
  const waiting = new Map(
    matches
      .filter((match) => !match.abandoned && !matchUidsWithStats.has(match.match_uid))
      .map((match) => [match.match_uid, match])
  );
  if (waiting.size === 0) return NO_LIVE_STATS;
  try {
    const rows = await prisma.aflLiveStats.findMany({
      where: { matchUid: { in: [...waiting.keys()] } },
    });
    const stats = rows.flatMap(({ matchUid, playersJson, checkedAt }) => {
      const match = waiting.get(matchUid);
      if (!match || checkedAt < new Date(match.start_time_utc)) return [];
      return (playersJson as unknown as StoredLine[]).map((line) => ({
        match_uid: matchUid,
        player_uid: line.aflPlayerId,
        player_name: line.name,
        team: line.team,
        team_abbr: line.teamAbbr,
        season: match.season,
        round_number: match.round_number,
        source: AFL_STATS_PROVIDER,
        last_seen_at: checkedAt.toISOString(),
        stats: line.stats,
        live: true as const,
      }));
    });
    if (stats.length === 0) return NO_LIVE_STATS;
    const links = await prisma.playerExternalIdentity.findMany({
      where: {
        provider: AFL_STATS_PROVIDER,
        externalId: { in: stats.map((row) => row.player_uid) },
        verifiedAt: { not: null },
      },
      select: { externalId: true, playerId: true },
    });
    return {
      stats,
      playerIdByAflId: new Map(links.map((link) => [link.externalId, link.playerId])),
    };
  } catch (error) {
    logger.error('Live AFL stats could not be read', { error });
    return NO_LIVE_STATS;
  }
}

/** The matches, with one that has live stats shown as being played even if the fixture lags behind. */
export function startedByLiveStats(
  matches: readonly RawRoundMatch[],
  live: LiveRoundStats
): RawRoundMatch[] {
  const started = new Set<unknown>(live.stats.map((row) => row.match_uid));
  return matches.map((match) =>
    match.status === 'scheduled' && started.has(match.match_uid)
      ? { ...match, status: 'in_progress' }
      : match
  );
}
