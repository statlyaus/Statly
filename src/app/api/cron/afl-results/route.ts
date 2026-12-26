import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import {
  readFixtureGamesStartedBetween,
  readMissingAflResults,
} from '@/server/etl/missingAflResults';
import { announceGauntletResults } from '@/server/tipping/gauntletResult';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Called hourly by netlify/functions/cron-afl-results.mts. Each AFL game whose result is missing 6
// hours after its scheduled end is logged as an error, which logger forwards to Sentry, and the run
// answers 500. A stored result that no fixture game joins (so no player's stats either, #1315) is
// logged and fails the run the same way. See docs/runbooks/monitoring-and-alerts.md.
// It first announces a Gauntlet that the results have decided: nothing names a winner until then. A
// failure there is logged and answers 500, and the check still runs.
export async function GET(request: NextRequest) {
  if (!(await isCronOrSchedulerAuthorized(request))) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let gauntletFailed = false;
  try {
    const { announced, failed } = await announceGauntletResults();
    if (announced.length > 0) logger.info('Gauntlet result announced', { seasons: announced });
    gauntletFailed = failed.length > 0;
    for (const { season, error } of failed) {
      logger.error(`Failed to announce the ${season} Gauntlet result`, error);
    }
  } catch (error) {
    gauntletFailed = true;
    logger.error('Failed to check for Gauntlet results', error);
  }

  try {
    const { checked, missing, unjoined } = await readMissingAflResults({
      now: new Date(),
      prisma,
      readFixture: readFixtureGamesStartedBetween,
    });
    for (const game of missing) {
      logger.error(
        `Missing AFL result: ${game.home_team} v ${game.away_team} (${game.match_uid}) has no result 6 hours after its scheduled end`,
        { matchUid: game.match_uid, startTimeUtc: game.start_time_utc }
      );
    }
    for (const result of unjoined) {
      logger.error(
        `Unjoined AFL result: ${result.matchUid} matches no fixture game, so No Losers scoring cannot use it`,
        { matchUid: result.matchUid, season: result.season, round: result.round }
      );
    }
    const ok = missing.length === 0 && unjoined.length === 0 && !gauntletFailed;
    return NextResponse.json(
      {
        ok,
        checked,
        missing: missing.map((game) => game.match_uid),
        unjoined: unjoined.map((result) => result.matchUid),
      },
      { status: ok ? 200 : 500, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    logger.error('Failed to check for missing AFL results', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to check for missing AFL results' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
