/**
 * The PostgreSQL side of `etl/liveStats.ts`. `prisma/schema.prisma` owns the shape of `AflLiveStats`;
 * `tests/integration/aflLiveStats.test.ts` checks these statements against it.
 */
import type { Pool } from 'pg';

import { UNLISTED_DATA_SOURCE } from './fixtureIngest';
import type { WindowMatch } from './liveScoreStore';
import type { PlayerLine } from './liveStats';

export type LiveStatsWrite = {
  matchUid: string;
  players: PlayerLine[];
  /** When the AFL gave these numbers. */
  checkedAt: Date;
};

export interface LiveStatsStore {
  /** The listed matches that start between the two times and have no Footywire stats yet. */
  readMatches(fromMs: number, toMs: number): Promise<WindowMatch[]>;
  /** Replaces each match's players whole, never with older ones, such as from another run of the job. */
  write(rows: readonly LiveStatsWrite[]): Promise<void>;
}

export function pgLiveStatsStore(pool: Pick<Pool, 'query'>): LiveStatsStore {
  return {
    async readMatches(fromMs, toMs) {
      const { rows } = await pool.query<Omit<WindowMatch, 'startMs'> & { start: Date }>(
        `SELECT "matchUid", "homeTeam", "awayTeam", ("startTimeUtc" AT TIME ZONE 'UTC') AS "start"
           FROM "AflMatch" AS m
          WHERE ("startTimeUtc" AT TIME ZONE 'UTC') BETWEEN $1::timestamptz AND $2::timestamptz
            AND "dataSource" <> $3
            AND NOT EXISTS (SELECT 1 FROM "PlayerMatchStat" AS s WHERE s."matchUid" = m."matchUid")`,
        [new Date(fromMs).toISOString(), new Date(toMs).toISOString(), UNLISTED_DATA_SOURCE]
      );
      return rows.map(({ start, ...match }) => ({ ...match, startMs: start.getTime() }));
    },
    async write(rows) {
      await pool.query(
        `INSERT INTO "AflLiveStats" ("matchUid", "playersJson", "checkedAt")
         SELECT uid, players::jsonb, (checked AT TIME ZONE 'UTC')
           FROM unnest($1::text[], $2::text[], $3::timestamptz[]) AS given(uid, players, checked)
         ON CONFLICT ("matchUid") DO UPDATE SET
           "playersJson" = EXCLUDED."playersJson",
           "checkedAt" = EXCLUDED."checkedAt"
         WHERE "AflLiveStats"."checkedAt" <= EXCLUDED."checkedAt"`,
        [
          rows.map(({ matchUid }) => matchUid),
          rows.map(({ players }) => JSON.stringify(players)),
          rows.map(({ checkedAt }) => checkedAt.toISOString()),
        ]
      );
    },
  };
}
