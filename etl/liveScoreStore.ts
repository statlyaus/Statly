/**
 * The PostgreSQL side of `etl/liveScores.ts`. `prisma/schema.prisma` owns the shape of
 * `AflLiveScore` and `AflLiveScoreChange`; `tests/integration/aflLiveScore.test.ts` checks these statements against it.
 */
import type { Pool } from 'pg';

import { UNLISTED_DATA_SOURCE } from './fixtureIngest';

export type WindowMatch = {
  matchUid: string;
  homeTeam: string;
  awayTeam: string;
  startMs: number;
};

export type LiveScoreWrite = {
  matchUid: string;
  homePoints: number;
  awayPoints: number;
  /** Null when unknown. Behinds are the points left over. */
  homeGoals: number | null;
  awayGoals: number | null;
  clock: string | null;
  percentComplete: number;
  /** When the feed last stood by this score, which is not when it is saved if a save had to wait. */
  checkedAt: Date;
};

export interface LiveScoreStore {
  /** The listed matches that start between the two times. */
  readMatches(fromMs: number, toMs: number): Promise<WindowMatch[]>;
  /**
   * Saves each score, and a change where the points or the part of the match ("Q2", "Half Time") differ
   * from the last one saved. Never replaces a score checked later, such as one from another run of the
   * job.
   */
  write(scores: readonly LiveScoreWrite[]): Promise<void>;
}

export function pgLiveScoreStore(pool: Pick<Pool, 'query'>): LiveScoreStore {
  return {
    async readMatches(fromMs, toMs) {
      const { rows } = await pool.query<Omit<WindowMatch, 'startMs'> & { start: Date }>(
        `SELECT "matchUid", "homeTeam", "awayTeam", ("startTimeUtc" AT TIME ZONE 'UTC') AS "start"
           FROM "AflMatch"
          WHERE ("startTimeUtc" AT TIME ZONE 'UTC') BETWEEN $1::timestamptz AND $2::timestamptz
            AND "dataSource" <> $3`,
        [new Date(fromMs).toISOString(), new Date(toMs).toISOString(), UNLISTED_DATA_SOURCE]
      );
      return rows.map(({ start, ...match }) => ({ ...match, startMs: start.getTime() }));
    },
    async write(scores) {
      await pool.query(
        `WITH s AS (
           SELECT uid, home, away, hg, ag, clock, pct, (checked AT TIME ZONE 'UTC') AS checked
             FROM unnest($1::text[], $2::int[], $3::int[], $4::int[], $5::int[], $6::text[],
                         $7::int[], $8::timestamptz[])
               AS given(uid, home, away, hg, ag, clock, pct, checked)
         ), change AS (
           INSERT INTO "AflLiveScoreChange"
             ("matchUid", "at", "homePoints", "awayPoints", "homeGoals", "awayGoals", "clock",
              "percentComplete")
           SELECT s.uid, s.checked, s.home, s.away, s.hg, s.ag, s.clock, s.pct
             FROM s LEFT JOIN "AflLiveScore" AS last ON last."matchUid" = s.uid
            WHERE last."matchUid" IS NULL
               OR (last."checkedAt" <= s.checked
                   AND (last."homePoints" <> s.home OR last."awayPoints" <> s.away
                        OR split_part(last."clock", ' ', 1) IS DISTINCT FROM split_part(s.clock, ' ', 1)))
           ON CONFLICT DO NOTHING
         )
         INSERT INTO "AflLiveScore"
           ("matchUid", "homePoints", "awayPoints", "homeGoals", "awayGoals", "clock",
            "percentComplete", "checkedAt")
         SELECT uid, home, away, hg, ag, clock, pct, checked FROM s
         ON CONFLICT ("matchUid") DO UPDATE SET
           "homePoints" = EXCLUDED."homePoints",
           "awayPoints" = EXCLUDED."awayPoints",
           "homeGoals" = EXCLUDED."homeGoals",
           "awayGoals" = EXCLUDED."awayGoals",
           "clock" = EXCLUDED."clock",
           "percentComplete" = EXCLUDED."percentComplete",
           "checkedAt" = EXCLUDED."checkedAt"
         WHERE "AflLiveScore"."checkedAt" <= EXCLUDED."checkedAt"`,
        [
          scores.map((score) => score.matchUid),
          scores.map((score) => score.homePoints),
          scores.map((score) => score.awayPoints),
          scores.map((score) => score.homeGoals),
          scores.map((score) => score.awayGoals),
          scores.map((score) => score.clock),
          scores.map((score) => score.percentComplete),
          scores.map((score) => score.checkedAt.toISOString()),
        ]
      );
    },
  };
}
