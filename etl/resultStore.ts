/**
 * The PostgreSQL side of etl/resultIngest.ts: `AflMatchResult` in the fantasy database, whose shape
 * prisma/schema.prisma and its migration own. The ETL image carries no Prisma client, so these few
 * statements are written by hand; tests/integration/aflMatchResultIngest.test.ts runs them against
 * the migrated schema.
 */
import type { Pool, PoolClient } from 'pg';

import type {
  MatchResult,
  ResultStore,
  ResultStoreTransaction,
  StoredMatchResult,
} from './resultIngest';

// Any constant shared by every writer of AflMatchResult; the season is the second key.
const RESULT_LOCK_CLASS = 1292;
const INSERT_BATCH_SIZE = 500;

function transactionOn(client: PoolClient): ResultStoreTransaction {
  return {
    async read(season, matchIds, matchUids) {
      const { rows } = await client.query<StoredMatchResult>(
        `SELECT "id", "matchId", "matchUid", "contentHash", "homeClub", "awayClub", "homePoints", "awayPoints",
                "status", "supersededById"
           FROM "AflMatchResult"
          WHERE "season" = $1 AND "supersededById" IS NULL
            AND ("matchId" = ANY($2::text[]) OR "matchUid" = ANY($3::text[]))`,
        [season, matchIds, matchUids]
      );
      return rows;
    },
    async insert(id: string, result: MatchResult, fetchedAt: Date) {
      await client.query(
        `INSERT INTO "AflMatchResult"
           ("id", "season", "round", "matchId", "matchUid", "homeClub", "awayClub", "homePoints",
            "awayPoints", "margin", "status", "fetchedAt", "contentHash")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::"AflMatchResultStatus",
                 ($12::timestamptz AT TIME ZONE 'UTC'), $13)`,
        [
          id,
          result.season,
          result.round,
          result.matchId,
          result.matchUid,
          result.homeClub,
          result.awayClub,
          result.homePoints,
          result.awayPoints,
          result.margin,
          result.status,
          // Prisma stores UTC in timestamp-without-zone columns; pg would send a Date in local time.
          fetchedAt.toISOString(),
          result.contentHash,
        ]
      );
    },
    async insertMany(entries, fetchedAt) {
      if (entries.length === 0) return;
      const fetchedAtIso = fetchedAt.toISOString();
      for (let offset = 0; offset < entries.length; offset += INSERT_BATCH_SIZE) {
        const batch = entries.slice(offset, offset + INSERT_BATCH_SIZE);
        await client.query(
          `INSERT INTO "AflMatchResult"
             ("id", "season", "round", "matchId", "matchUid", "homeClub", "awayClub", "homePoints",
              "awayPoints", "margin", "status", "fetchedAt", "contentHash")
           SELECT t.id,
                  t.season,
                  t.round,
                  t.match_id,
                  t.match_uid,
                  t.home_club,
                  t.away_club,
                  t.home_points,
                  t.away_points,
                  t.margin,
                  t.status::"AflMatchResultStatus",
                  ($12::timestamptz AT TIME ZONE 'UTC'),
                  t.content_hash
             FROM unnest(
               $1::text[],
               $2::int4[],
               $3::int4[],
               $4::text[],
               $5::text[],
               $6::text[],
               $7::text[],
               $8::int4[],
               $9::int4[],
               $10::int4[],
               $11::text[],
               $13::text[]
             ) AS t(
               id,
               season,
               round,
               match_id,
               match_uid,
               home_club,
               away_club,
               home_points,
               away_points,
               margin,
               status,
               content_hash
             )`,
          [
            batch.map(({ id }) => id),
            batch.map(({ result }) => result.season),
            batch.map(({ result }) => result.round),
            batch.map(({ result }) => result.matchId),
            batch.map(({ result }) => result.matchUid),
            batch.map(({ result }) => result.homeClub),
            batch.map(({ result }) => result.awayClub),
            batch.map(({ result }) => result.homePoints),
            batch.map(({ result }) => result.awayPoints),
            batch.map(({ result }) => result.margin),
            batch.map(({ result }) => result.status),
            // Prisma stores UTC in timestamp-without-zone columns; pg would send a Date in local time.
            fetchedAtIso,
            batch.map(({ result }) => result.contentHash),
          ]
        );
      }
    },
    async markSuperseded(previousId, nextId, reason) {
      const { rowCount } = await client.query(
        `UPDATE "AflMatchResult" SET "supersededById" = $2, "supersedeReason" = $3
          WHERE "id" = $1 AND "supersededById" IS NULL`,
        [previousId, nextId, reason]
      );
      if (rowCount !== 1) throw new Error(`Result ${previousId} is no longer current`);
    },
  };
}

export function pgResultStore(pool: Pool): ResultStore {
  return {
    async transaction(season, work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1, $2)', [RESULT_LOCK_CLASS, season]);
        const value = await work(transactionOn(client));
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
