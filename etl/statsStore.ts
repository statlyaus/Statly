/**
 * The PostgreSQL side of `etl/processFootywireData.ts`: `PlayerMatchStat` and `AflMatch` in the
 * fantasy database. Writes run atomically in a single transaction, skip unchanged checksums, and
 * attach canonical `playerId` only from reviewed `PlayerExternalIdentity` rows (`provider =
 * 'footywire'`, `verifiedAt IS NOT NULL`) — never matching by name.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { FixtureMatch } from './fixtureIngest';
import type { PlayerRow, ProcessedStats } from './normalizePlayerRow';

const STATS_LOCK_CLASS = 1294;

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
          WHERE "season" = $1 AND "roundNumber" = $2`,
        [season, round]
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

      const season = rows[0].season;
      const matchUids = [...new Set(rows.map((row) => row.matchUid))];
      const playerUids = [...new Set(rows.map((row) => row.footywirePlayerUid))];

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1, $2)', [STATS_LOCK_CLASS, season]);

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

        let written = 0;
        let skippedUnchanged = 0;
        const nowIso = new Date().toISOString();

        for (const row of rows) {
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

          await client.query(
            `INSERT INTO "PlayerMatchStat"
               ("id", "matchUid", "footywirePlayerUid", "playerId", "season", "roundNumber",
                "team", "teamAbbr", "opposition", "oppositionAbbr", "playerName",
                "statsJson", "rawRowJson", "disposals", "togPct",
                "sourceChecksum", "dataSource", "lastUpdatedAt")
             VALUES ($1, $2, $3, $4, $5, $6,
                     $7, $8, $9, $10, $11,
                     $12::jsonb, $13::jsonb, $14, $15,
                     $16, $17, ($18::timestamptz AT TIME ZONE 'UTC'))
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
              `pms_${randomUUID().replace(/-/g, '')}`,
              row.matchUid,
              row.footywirePlayerUid,
              resolvedPlayerId,
              row.season,
              row.roundNumber,
              row.team,
              row.teamAbbr,
              row.opposition,
              row.oppositionAbbr,
              row.playerName,
              JSON.stringify(row.stats),
              JSON.stringify(row.rawRow),
              row.disposals,
              row.togPct,
              row.sourceChecksum,
              row.dataSource,
              nowIso,
            ]
          );
          written += 1;
        }

        await client.query('COMMIT');
        return { staged: rows.length, written, skippedUnchanged };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
