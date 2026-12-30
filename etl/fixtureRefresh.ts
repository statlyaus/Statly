/**
 * How often the live guard re-reads the Footywire fixture. The page changes when a start time moves or
 * a result is posted, and a refresh is also what marks a started game `in_progress`. So the guard reads
 * it at its short interval (FIXTURE_REFRESH_MS, 15 minutes) only near those moments, and hourly
 * otherwise, for start times moved well ahead.
 *
 * Pure, so the schedule is tested without the guard's PostgreSQL start-up.
 */
import type { FixtureMatch } from './fixtureIngest';

/** The longest the fixture goes unread while a run is up. */
export const FIXTURE_IDLE_REFRESH_MS = 60 * 60 * 1000;
/** No game finishes sooner than this after its start, so no result can be posted. */
export const RESULT_POSSIBLE_AFTER_MS = 2 * 60 * 60 * 1000;
/** A game with no result by now may have been called off; the hourly refresh still finds a late one. */
export const RESULT_EXPECTED_WITHIN_MS = 12 * 60 * 60 * 1000;

/**
 * Whether a refresh now could change what tips, lineups or the stats fetch rely on: a game starts within
 * `refreshMs` (tips lock on its stored start), has started since the last refresh, or is waiting for its
 * result.
 */
export function fixtureMayChange(input: {
  matches: readonly Pick<FixtureMatch, 'status' | 'start_time_utc'>[];
  now: number;
  lastRefreshAt: number;
  refreshMs: number;
}): boolean {
  const { matches, now, lastRefreshAt, refreshMs } = input;
  return matches.some((match) => {
    const startsAt = Date.parse(match.start_time_utc);
    if (startsAt > lastRefreshAt) return startsAt - now <= refreshMs;
    const startedAgo = now - startsAt;
    return (
      match.status === 'in_progress' &&
      startedAgo >= RESULT_POSSIBLE_AFTER_MS &&
      startedAgo <= RESULT_EXPECTED_WITHIN_MS
    );
  });
}
