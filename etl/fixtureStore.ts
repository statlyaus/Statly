/**
 * The PostgreSQL side of `etl/fixtureIngest.ts` and `etl/liveGuard.ts`: `AflMatch` in the fantasy
 * database, whose shape `prisma/schema.prisma` and its migration own. The ETL image carries no
 * Prisma client, so these statements use `pg` directly and `tests/integration/aflEtlPostgresIngest.test.ts`
 * verifies them against the migrated schema.
 */
import type { Pool, PoolClient } from 'pg';

import { type FixtureMatch, type FixtureMatchStatus, UNLISTED_DATA_SOURCE } from './fixtureIngest';

// Advisory lock class shared by every writer of AflMatch; season is the second key.
const FIXTURE_LOCK_CLASS = 1293;
const UPSERT_BATCH_SIZE = 500;

export type StoredAflMatchRow = {
  matchUid: string;
  season: number;
  roundNumber: number;
  homeTeam: string;
  awayTeam: string;
  venue: string;
  startTimeUtc: Date;
  status: FixtureMatchStatus;
  confirmedByeTeamsJson: unknown;
  dataSource: string;
};

/** A started match whose player stats or result may need fetching (`etl/statsRefresh.ts`). */
export type StartedMatch = {
  matchUid: string;
  roundNumber: number;
  homeTeam: string;
  awayTeam: string;
  startsAt: Date;
  status: FixtureMatchStatus;
  /** Whether the database already has what is being fetched. */
  stored: boolean;
};

export interface FixtureStore {
  readStored(season: number): Promise<Map<string, Record<string, unknown>>>;
  write(matches: FixtureMatch[]): Promise<void>;
  readLiveWindowMatches(
    sinceIso: string,
    nowIso: string
  ): Promise<Array<Pick<FixtureMatch, 'status' | 'start_time_utc'>>>;
  /** Whether any fixture game's start falls between the two times; both may be ahead. */
  hasGameStartingBetween(fromIso: string, toIso: string): Promise<boolean>;
  /**
   * The season's started matches that have no player stats, and those with stats that started since
   * `recheckSinceIso`. A game recorded as abandoned (`recordAbandonedResult.ts`) never gets stats.
   */
  readStatsMatches(
    season: number,
    recheckSinceIso: string,
    nowIso: string
  ): Promise<StartedMatch[]>;
  /**
   * The same for results: `stored` means a current `AflMatchResult`. An abandoned game is left to the
   * season sweep, which supersedes its record if Footywire posts a score.
   */
  readResultMatches(
    season: number,
    recheckSinceIso: string,
    nowIso: string
  ): Promise<StartedMatch[]>;
}

function toStoredRecord(row: StoredAflMatchRow): Record<string, unknown> {
  return {
    match_uid: row.matchUid,
    season: row.season,
    round_number: row.roundNumber,
    round: row.roundNumber,
    home_team: row.homeTeam,
    away_team: row.awayTeam,
    venue: row.venue,
    start_time_utc: row.startTimeUtc.toISOString(),
    status: row.status,
    confirmed_bye_teams: Array.isArray(row.confirmedByeTeamsJson) ? row.confirmedByeTeamsJson : [],
    data_source: row.dataSource,
  };
}

/** `r` is the current result of match `m`, whichever club it names first. */
const CURRENT_RESULT_OF_MATCH = `r."season" = m."season" AND r."round" = m."roundNumber"
  AND r."supersededById" IS NULL
  AND r."homeClub" IN (m."homeTeam", m."awayTeam")
  AND r."awayClub" IN (m."homeTeam", m."awayTeam")`;

const STORED = {
  stats: `SELECT 1 FROM "PlayerMatchStat" s WHERE s."matchUid" = m."matchUid"`,
  result: `SELECT 1 FROM "AflMatchResult" r WHERE ${CURRENT_RESULT_OF_MATCH}`,
};

/** The matches among these that have a current result or any player stats, so were played or called off. */
async function matchesWithRecords(client: PoolClient, matchUids: string[]): Promise<Set<string>> {
  const { rows } = await client.query<{ matchUid: string }>(
    `SELECT m."matchUid"
       FROM "AflMatch" m
      WHERE m."matchUid" = ANY($1::text[])
        AND (EXISTS (${STORED.stats})
             OR EXISTS (${STORED.result}))`,
    [matchUids]
  );
  return new Set(rows.map((row) => row.matchUid));
}

export function pgFixtureStore(pool: Pool): FixtureStore {
  const startedMatches =
    (stored: string) => async (season: number, recheckSinceIso: string, nowIso: string) => {
      const { rows } = await pool.query<StartedMatch>(
        `SELECT * FROM (
           SELECT m."matchUid", m."roundNumber", m."homeTeam", m."awayTeam", m."status",
                  (m."startTimeUtc" AT TIME ZONE 'UTC') AS "startsAt",
                  EXISTS (${stored}) AS "stored"
             FROM "AflMatch" m
            WHERE m."season" = $1
              AND m."dataSource" <> $4
              AND m."startTimeUtc" <= ($3::timestamptz AT TIME ZONE 'UTC')
              AND NOT EXISTS (SELECT 1 FROM "AflMatchResult" r
                               WHERE ${CURRENT_RESULT_OF_MATCH} AND r."status" = 'ABANDONED')
         ) started
         WHERE NOT "stored" OR "startsAt" >= $2::timestamptz`,
        [season, recheckSinceIso, nowIso, UNLISTED_DATA_SOURCE]
      );
      return rows;
    };

  return {
    readStatsMatches: startedMatches(STORED.stats),
    readResultMatches: startedMatches(STORED.result),

    async readStored(season: number) {
      const { rows } = await pool.query<StoredAflMatchRow>(
        `SELECT "matchUid", "season", "roundNumber", "homeTeam", "awayTeam", "venue",
                ("startTimeUtc" AT TIME ZONE 'UTC') AS "startTimeUtc",
                "status", "confirmedByeTeamsJson", "dataSource"
           FROM "AflMatch"
          WHERE "season" = $1`,
        [season]
      );
      return new Map(rows.map((row) => [row.matchUid, toStoredRecord(row)]));
    },

    async write(matches: FixtureMatch[]) {
      if (matches.length === 0) return;

      // Collapse duplicate match_uid entries (last-write-wins) so ON CONFLICT DO UPDATE never
      // attempts to update the same row twice within a single UNNEST statement.
      const dedupedByUid = new Map<string, FixtureMatch>();
      for (const match of matches) {
        dedupedByUid.set(match.match_uid, match);
      }
      let uniqueMatches = [...dedupedByUid.values()];
      const seasons = [...new Set(uniqueMatches.map((match) => match.season))].sort(
        (a, b) => a - b
      );

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const season of seasons) {
          await client.query('SELECT pg_advisory_xact_lock($1, $2)', [FIXTURE_LOCK_CLASS, season]);
        }
        const nowIso = new Date().toISOString();

        // A row with a result or stats is never taken out of the fixture (`leftoverMatches`).
        const leftovers = uniqueMatches.filter(
          (match) => match.data_source === UNLISTED_DATA_SOURCE
        );
        if (leftovers.length > 0) {
          const kept = await matchesWithRecords(
            client,
            leftovers.map((match) => match.match_uid)
          );
          uniqueMatches = uniqueMatches.filter(
            (match) => match.data_source !== UNLISTED_DATA_SOURCE || !kept.has(match.match_uid)
          );
        }

        for (let offset = 0; offset < uniqueMatches.length; offset += UPSERT_BATCH_SIZE) {
          const batch = uniqueMatches.slice(offset, offset + UPSERT_BATCH_SIZE);
          await client.query(
            `INSERT INTO "AflMatch"
               ("matchUid", "season", "roundNumber", "homeTeam", "awayTeam", "venue",
                "startTimeUtc", "status", "confirmedByeTeamsJson", "dataSource", "lastUpdatedAt")
             SELECT t.match_uid,
                    t.season,
                    t.round_number,
                    t.home_team,
                    t.away_team,
                    t.venue,
                    (t.start_time_utc::timestamptz AT TIME ZONE 'UTC'),
                    t.status::"AflMatchStatus",
                    t.confirmed_bye_teams_json::jsonb,
                    t.data_source,
                    ($11::timestamptz AT TIME ZONE 'UTC')
               FROM unnest(
                 $1::text[],
                 $2::int4[],
                 $3::int4[],
                 $4::text[],
                 $5::text[],
                 $6::text[],
                 $7::text[],
                 $8::text[],
                 $9::text[],
                 $10::text[]
               ) AS t(
                 match_uid,
                 season,
                 round_number,
                 home_team,
                 away_team,
                 venue,
                 start_time_utc,
                 status,
                 confirmed_bye_teams_json,
                 data_source
               )
             ON CONFLICT ("matchUid") DO UPDATE SET
               "season" = EXCLUDED."season",
               "roundNumber" = EXCLUDED."roundNumber",
               "homeTeam" = EXCLUDED."homeTeam",
               "awayTeam" = EXCLUDED."awayTeam",
               "venue" = EXCLUDED."venue",
               "startTimeUtc" = EXCLUDED."startTimeUtc",
               "status" = EXCLUDED."status",
               "confirmedByeTeamsJson" = EXCLUDED."confirmedByeTeamsJson",
               "dataSource" = EXCLUDED."dataSource",
               "lastUpdatedAt" = EXCLUDED."lastUpdatedAt"`,
            [
              batch.map((match) => match.match_uid),
              batch.map((match) => match.season),
              batch.map((match) => match.round_number),
              batch.map((match) => match.home_team),
              batch.map((match) => match.away_team),
              batch.map((match) => match.venue),
              batch.map((match) => match.start_time_utc),
              batch.map((match) => match.status),
              batch.map((match) => JSON.stringify(match.confirmed_bye_teams)),
              batch.map((match) => match.data_source),
              nowIso,
            ]
          );
        }

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async readLiveWindowMatches(sinceIso: string, nowIso: string) {
      const { rows } = await pool.query<{
        status: FixtureMatchStatus;
        startTimeUtc: Date;
      }>(
        `SELECT "status", ("startTimeUtc" AT TIME ZONE 'UTC') AS "startTimeUtc"
           FROM "AflMatch"
          WHERE "status" = 'in_progress'
             OR ("startTimeUtc" >= ($1::timestamptz AT TIME ZONE 'UTC')
                 AND "startTimeUtc" <= ($2::timestamptz AT TIME ZONE 'UTC'))`,
        [sinceIso, nowIso]
      );
      return rows.map((row) => ({
        status: row.status,
        start_time_utc: row.startTimeUtc.toISOString(),
      }));
    },

    async hasGameStartingBetween(fromIso: string, toIso: string) {
      const { rows } = await pool.query<{ exists: number }>(
        `SELECT 1 AS "exists"
           FROM "AflMatch"
          WHERE "startTimeUtc" >= ($1::timestamptz AT TIME ZONE 'UTC')
            AND "startTimeUtc" <= ($2::timestamptz AT TIME ZONE 'UTC')
          LIMIT 1`,
        [fromIso, toIso]
      );
      return rows.length > 0;
    },
  };
}
