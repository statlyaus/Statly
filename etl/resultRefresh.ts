/**
 * When the live guard re-reads the whole season's Footywire results. New results and corrections in
 * a match's first 7 days come match by match, on the same schedule as player stats
 * (./statsRefresh.ts). The season sweep is for a correction to an older game (#1315). It reads one
 * page per match (about 10 minutes for a season) and the guard does nothing else meanwhile, so it
 * runs once in a Monday and a Thursday evening run, outside live windows, and only while a game
 * started within RESULTS_SWEEP_WINDOW_MS. Two days a week, so one failed run does not lose a week.
 */

/** A season sweep runs only while a game started within this window (owner decision 2026-11-15). */
export const RESULTS_SWEEP_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** How long a failed sweep waits before the same run tries it again. */
export const RESULTS_SWEEP_RETRY_MS = 3 * 60 * 60 * 1000;
/** A season sweep's R pipeline limit; the default 5-minute limit fits only a few named matches. */
export const RESULTS_FULL_SWEEP_TIMEOUT_MS = 30 * 60 * 1000;

/** Whether a run that started then falls on a sweep day in Melbourne, where the runs are scheduled. */
export function isSweepDay(startedAt: number): boolean {
  const weekday = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Melbourne',
    weekday: 'long',
  }).format(startedAt);
  return weekday === 'Monday' || weekday === 'Thursday';
}
