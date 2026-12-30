import 'server-only';

import type { Prisma } from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getRoundMatchesResult, getRoundPlayerStatsResult } from '@/server/etl/etlRoundData';
import {
  FOOTYWIRE_STATS_PROVIDER,
  resolveFootywirePlayerIds,
} from '@/server/players/footywireIdentity';

import type { CachedRoundEtlData } from './roundEtlDataCache';

/** Rounds kept in this process: the live one, and a few that people look back at. */
export const MAX_REUSED_ROUNDS = 4;

/** Global AFL data, the same for every league, so the key is the AFL season and round alone. */
const reusedRounds = new Map<string, ReusedRound>();

interface VersionedRound {
  version: string | null;
  data: CachedRoundEtlData;
}

interface ReusedRound {
  /** The version that started the read; once it is done, the version of exactly the rows it read. */
  version: string | null;
  loaded: Promise<VersionedRound>;
}

/**
 * One value for every row `loadRoundEtlData` reads, or null when the round has none. It changes
 * whenever one of them is inserted, deleted or written by anyone, because PostgreSQL gives each write
 * a new `xmin`. The rows' own times would miss changes: linking a player leaves `lastUpdatedAt` alone
 * (footywireIdentity.ts), and superseding a result sets no time at all.
 */
async function readRoundVersion(
  season: number,
  round: number,
  client: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma
): Promise<string | null> {
  const [row] = await client.$queryRaw<Array<{ version: string | null }>>`
    WITH "stats" AS (
      SELECT "id", xmin, "footywirePlayerUid"
        FROM "PlayerMatchStat"
       WHERE "season" = ${season} AND "roundNumber" = ${round}
    ), "written" AS (
      SELECT 'stat ' || "id" || ' ' || xmin::text AS "row" FROM "stats"
      UNION ALL
      SELECT 'match ' || "matchUid" || ' ' || xmin::text
        FROM "AflMatch"
       WHERE "season" = ${season} AND "roundNumber" = ${round}
      UNION ALL
      SELECT 'result ' || "id" || ' ' || xmin::text
        FROM "AflMatchResult"
       WHERE "season" = ${season} AND "round" = ${round}
      UNION ALL
      SELECT 'link ' || "id" || ' ' || xmin::text
        FROM "PlayerExternalIdentity"
       WHERE "provider" = ${FOOTYWIRE_STATS_PROVIDER}
         AND "externalId" IN (SELECT "footywirePlayerUid" FROM "stats")
    )
    SELECT md5(string_agg("row", ',' ORDER BY "row" COLLATE "C")) AS "version" FROM "written"`;
  return row?.version ?? null;
}

async function loadRoundEtlData(
  season: number,
  round: number,
  client: Prisma.TransactionClient = prisma
): Promise<CachedRoundEtlData> {
  const [statsResult, matchesResult] = await Promise.all([
    getRoundPlayerStatsResult(season, round, client),
    getRoundMatchesResult(season, round, client),
  ]);
  const playerIdByEtlId = await resolveFootywirePlayerIds(
    statsResult.ok ? statsResult.stats.map((row) => row.player_uid) : [],
    client
  );
  return { statsResult, matchesResult, playerIdByEtlId };
}

/**
 * The round and the version of exactly those rows, from one snapshot. Read apart, a row that arrived
 * between the two and was later deleted would leave the version as it was and be served for good.
 */
function loadVersionedRound(season: number, round: number): Promise<VersionedRound> {
  return prisma.$transaction(
    async (tx) => ({
      version: await readRoundVersion(season, round, tx),
      data: await loadRoundEtlData(season, round, tx),
    }),
    // A busy connection pool can take longer than Prisma's default 2 seconds to free a connection.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000, timeout: 15_000 }
  );
}

function startVersionedRead(key: string, version: string, season: number, round: number) {
  const entry: ReusedRound = { version, loaded: loadVersionedRound(season, round) };
  const forget = () => {
    if (reusedRounds.get(key) === entry) reusedRounds.delete(key);
  };
  entry.loaded.then((loaded) => {
    entry.version = loaded.version;
    if (!loaded.data.statsResult.ok || !loaded.data.matchesResult.ok) forget();
  }, forget);
  return entry;
}

/**
 * An AFL round's stats, matches and player links, reusing the last read of them while the database
 * still holds exactly those rows.
 */
export async function loadReusedRoundEtlData(
  season: number,
  round: number
): Promise<CachedRoundEtlData> {
  try {
    const version = await readRoundVersion(season, round);
    if (version !== null) {
      const key = `${season}:${round}`;
      const reused = reusedRounds.get(key);
      const shared = reused?.version === version;
      const entry = shared ? reused : startVersionedRead(key, version, season, round);
      // Set last, so the round used longest ago is first and is the one dropped.
      reusedRounds.delete(key);
      reusedRounds.set(key, entry);
      for (const oldest of reusedRounds.keys()) {
        if (reusedRounds.size <= MAX_REUSED_ROUNDS) break;
        reusedRounds.delete(oldest);
      }

      const loaded = await entry.loaded;
      // A read joined while it was under way may hold other rows than this request found.
      if (!shared || loaded.version === version) return loaded.data;
    }
  } catch (error) {
    logger.warn('AFL round could not be reused; reading it directly', { season, round, error });
  }
  return loadRoundEtlData(season, round);
}
