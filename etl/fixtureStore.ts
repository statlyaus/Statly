/**
 * The PostgreSQL side of `etl/fixtureIngest.ts` and `etl/liveGuard.ts`: `AflMatch` in the fantasy
 * database, whose shape `prisma/schema.prisma` and its migration own. The ETL image carries no
 * Prisma client, so these statements use `pg` directly and `tests/integration/aflEtlPostgresIngest.test.ts`
 * verifies them against the migrated schema.
 */
import type { Pool } from 'pg';

import type { FixtureMatch, FixtureMatchStatus } from './fixtureIngest';

// Advisory lock class shared by every writer of AflMatch; season is the second key.
const FIXTURE_LOCK_CLASS = 1293;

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

export interface FixtureStore {
  readStored(season: number): Promise<Map<string, Record<string, unknown>>>;
  write(matches: FixtureMatch[]): Promise<void>;
  readLiveWindowMatches(
    sinceIso: string,
    nowIso: string
  ): Promise<Array<Pick<FixtureMatch, 'status' | 'start_time_utc'>>>;
  hasGameStartedSince(sinceIso: string, nowIso: string): Promise<boolean>;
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

export function pgFixtureStore(pool: Pool): FixtureStore {
  return {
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
      const season = matches[0].season;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1, $2)', [FIXTURE_LOCK_CLASS, season]);
        const nowIso = new Date().toISOString();

        for (const match of matches) {
          await client.query(
            `INSERT INTO "AflMatch"
               ("matchUid", "season", "roundNumber", "homeTeam", "awayTeam", "venue",
                "startTimeUtc", "status", "confirmedByeTeamsJson", "dataSource", "lastUpdatedAt")
             VALUES ($1, $2, $3, $4, $5, $6,
                     ($7::timestamptz AT TIME ZONE 'UTC'),
                     $8::"AflMatchStatus",
                     $9::jsonb,
                     $10,
                     ($11::timestamptz AT TIME ZONE 'UTC'))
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
              match.match_uid,
              match.season,
              match.round_number,
              match.home_team,
              match.away_team,
              match.venue,
              match.start_time_utc,
              match.status,
              JSON.stringify(match.confirmed_bye_teams),
              match.data_source,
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

    async hasGameStartedSince(sinceIso: string, nowIso: string) {
      const { rows } = await pool.query<{ exists: number }>(
        `SELECT 1 AS "exists"
           FROM "AflMatch"
          WHERE "startTimeUtc" >= ($1::timestamptz AT TIME ZONE 'UTC')
            AND "startTimeUtc" <= ($2::timestamptz AT TIME ZONE 'UTC')
          LIMIT 1`,
        [sinceIso, nowIso]
      );
      return rows.length > 0;
    },
  };
}
