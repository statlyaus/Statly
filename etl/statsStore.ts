/**
 * The PostgreSQL side of `etl/processFootywireData.ts`: `PlayerMatchStat` and `AflMatch` in the
 * fantasy database. Writes run atomically in a single transaction, skip unchanged checksums, and
 * attach canonical `playerId` only from reviewed `PlayerExternalIdentity` rows (`provider =
 * 'footywire'`, `verifiedAt IS NOT NULL`) — never matching by name.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { type FixtureMatch, UNLISTED_DATA_SOURCE } from './fixtureIngest';
import type { PlayerRow, ProcessedStats } from './normalizePlayerRow';

const STATS_LOCK_CLASS = 1294;
const UPSERT_BATCH_SIZE = 500;

export type StoredFixtureMatch = Pick<
  FixtureMatch,
  'match_uid' | 'home_team' | 'away_team' | 'status'
>;

export interface PreparedPlayerStatRow {
  matchUid: string;
  footywirePlayerUid: string;
  season: number;
  roundNumber: number;
  team: string;
  teamAbbr: string;
  opposition: string;
  oppositionAbbr: string;
  playerName: string;
  stats: ProcessedStats;
  rawRow: PlayerRow;
  disposals: number | null;
  togPct: number | null;
  sourceChecksum: string;
  dataSource: string;
}

export interface StatsStore {
  readRoundFixture(season: number, round: number): Promise<StoredFixtureMatch[]>;
  upsertStats(
    rows: readonly PreparedPlayerStatRow[]
  ): Promise<{ staged: number; written: number; skippedUnchanged: number }>;
}

export function pgStatsStore(pool: Pool): StatsStore {
  return {
    async readRoundFixture(season: number, round: number): Promise<StoredFixtureMatch[]> {
      const { rows } = await pool.query<{
        matchUid: string;
        homeTeam: string;
        awayTeam: string;
        status: FixtureMatch['status'];
      }>(
        `SELECT "matchUid", "homeTeam", "awayTeam", "status"
           FROM "AflMatch"
          WHERE "season" = $1 AND "roundNumber" = $2 AND "dataSource" <> $3`,
        [season, round, UNLISTED_DATA_SOURCE]
      );
      return rows.map((row) => ({
        match_uid: row.matchUid,
        home_team: row.homeTeam,
        away_team: row.awayTeam,
        status: row.status,
      }));
    },

    async upsertStats(rows: readonly PreparedPlayerStatRow[]) {
      if (rows.length === 0) {
        return { staged: 0, written: 0, skippedUnchanged: 0 };
      }

      // Collapse duplicate (matchUid, footywirePlayerUid) keys (last-write-wins) so ON CONFLICT DO
      // UPDATE never attempts to update the same row twice within a single UNNEST statement.
      const dedupedByKey = new Map<string, PreparedPlayerStatRow>();
      for (const row of rows) {
        dedupedByKey.set(`${row.matchUid}|${row.footywirePlayerUid}`, row);
      }
      const uniqueRows = [...dedupedByKey.values()];
      const seasons = [...new Set(uniqueRows.map((row) => row.season))].sort((a, b) => a - b);
      const matchUids = [...new Set(uniqueRows.map((row) => row.matchUid))];
      const playerUids = [...new Set(uniqueRows.map((row) => row.footywirePlayerUid))];

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const season of seasons) {
          await client.query('SELECT pg_advisory_xact_lock($1, $2)', [STATS_LOCK_CLASS, season]);
        }

        const [existingResult, identitiesResult] = await Promise.all([
          client.query<{
            matchUid: string;
            footywirePlayerUid: string;
            sourceChecksum: string;
            playerId: string | null;
          }>(
            `SELECT "matchUid", "footywirePlayerUid", "sourceChecksum", "playerId"
               FROM "PlayerMatchStat"
              WHERE "matchUid" = ANY($1::text[])`,
            [matchUids]
          ),
          client.query<{ externalId: string; playerId: string }>(
            `SELECT "externalId", "playerId"
               FROM "PlayerExternalIdentity"
              WHERE "provider" = 'footywire'
                AND "verifiedAt" IS NOT NULL
                AND "externalId" = ANY($1::text[])`,
            [playerUids]
          ),
        ]);

        const existingByKey = new Map(
          existingResult.rows.map((row) => [`${row.matchUid}|${row.footywirePlayerUid}`, row])
        );
        const verifiedPlayerByExternalId = new Map(
          identitiesResult.rows.map((row) => [row.externalId, row.playerId])
        );

        let skippedUnchanged = 0;
        const rowsToWrite: Array<{
          row: PreparedPlayerStatRow;
          resolvedPlayerId: string | null;
        }> = [];

        for (const row of uniqueRows) {
          const key = `${row.matchUid}|${row.footywirePlayerUid}`;
          const resolvedPlayerId = verifiedPlayerByExternalId.get(row.footywirePlayerUid) ?? null;
          const existing = existingByKey.get(key);

          if (
            existing &&
            existing.sourceChecksum === row.sourceChecksum &&
            existing.playerId === resolvedPlayerId
          ) {
            skippedUnchanged += 1;
            continue;
          }

          rowsToWrite.push({ row, resolvedPlayerId });
        }

        const nowIso = new Date().toISOString();
        for (let offset = 0; offset < rowsToWrite.length; offset += UPSERT_BATCH_SIZE) {
          const batch = rowsToWrite.slice(offset, offset + UPSERT_BATCH_SIZE);
          await client.query(
            `INSERT INTO "PlayerMatchStat"
               ("id", "matchUid", "footywirePlayerUid", "playerId", "season", "roundNumber",
                "team", "teamAbbr", "opposition", "oppositionAbbr", "playerName",
                "statsJson", "rawRowJson", "disposals", "togPct",
                "sourceChecksum", "dataSource", "lastUpdatedAt")
             SELECT t.id,
                    t.match_uid,
                    t.footywire_player_uid,
                    t.player_id,
                    t.season,
                    t.round_number,
                    t.team,
                    t.team_abbr,
                    t.opposition,
                    t.opposition_abbr,
                    t.player_name,
                    t.stats_json::jsonb,
                    t.raw_row_json::jsonb,
                    t.disposals,
                    t.tog_pct,
                    t.source_checksum,
                    t.data_source,
                    ($18::timestamptz AT TIME ZONE 'UTC')
               FROM unnest(
                 $1::text[],
                 $2::text[],
                 $3::text[],
                 $4::text[],
                 $5::int4[],
                 $6::int4[],
                 $7::text[],
                 $8::text[],
                 $9::text[],
                 $10::text[],
                 $11::text[],
                 $12::text[],
                 $13::text[],
                 $14::int4[],
                 $15::float8[],
                 $16::text[],
                 $17::text[]
               ) AS t(
                 id,
                 match_uid,
                 footywire_player_uid,
                 player_id,
                 season,
                 round_number,
                 team,
                 team_abbr,
                 opposition,
                 opposition_abbr,
                 player_name,
                 stats_json,
                 raw_row_json,
                 disposals,
                 tog_pct,
                 source_checksum,
                 data_source
               )
             ON CONFLICT ("matchUid", "footywirePlayerUid") DO UPDATE SET
               "playerId" = EXCLUDED."playerId",
               "season" = EXCLUDED."season",
               "roundNumber" = EXCLUDED."roundNumber",
               "team" = EXCLUDED."team",
               "teamAbbr" = EXCLUDED."teamAbbr",
               "opposition" = EXCLUDED."opposition",
               "oppositionAbbr" = EXCLUDED."oppositionAbbr",
               "playerName" = EXCLUDED."playerName",
               "statsJson" = EXCLUDED."statsJson",
               "rawRowJson" = EXCLUDED."rawRowJson",
               "disposals" = EXCLUDED."disposals",
               "togPct" = EXCLUDED."togPct",
               "sourceChecksum" = EXCLUDED."sourceChecksum",
               "dataSource" = EXCLUDED."dataSource",
               "lastUpdatedAt" = EXCLUDED."lastUpdatedAt"`,
            [
              batch.map(() => `pms_${randomUUID().replace(/-/g, '')}`),
              batch.map(({ row }) => row.matchUid),
              batch.map(({ row }) => row.footywirePlayerUid),
              batch.map(({ resolvedPlayerId }) => resolvedPlayerId),
              batch.map(({ row }) => row.season),
              batch.map(({ row }) => row.roundNumber),
              batch.map(({ row }) => row.team),
              batch.map(({ row }) => row.teamAbbr),
              batch.map(({ row }) => row.opposition),
              batch.map(({ row }) => row.oppositionAbbr),
              batch.map(({ row }) => row.playerName),
              batch.map(({ row }) => JSON.stringify(row.stats)),
              batch.map(({ row }) => JSON.stringify(row.rawRow)),
              batch.map(({ row }) => row.disposals),
              batch.map(({ row }) => row.togPct),
              batch.map(({ row }) => row.sourceChecksum),
              batch.map(({ row }) => row.dataSource),
              nowIso,
            ]
          );
        }

        await client.query('COMMIT');
        return { staged: rows.length, written: rowsToWrite.length, skippedUnchanged };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
