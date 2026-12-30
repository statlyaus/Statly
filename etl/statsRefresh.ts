/**
 * Which matches the live guard reads player stats for, and which it reads results for. Footywire posts
 * both once, after full time, so a match is read when the database has none for it, then once in each
 * evening run for RESULTS_SWEEP_WINDOW_MS (7 days) in case Footywire corrects them. When nothing is
 * due, nothing is fetched. Stats and results each keep their own FetchAttempts.
 *
 * Pure, so the schedule is tested without the guard's PostgreSQL start-up.
 */
import type { RequestedMatch } from './fetchPipeline';
import type { StartedMatch } from './fixtureStore';

/** How long a match waits after a fetch that failed or found nothing posted. */
export const STATS_RETRY_MS = 10 * 60 * 1000;
/**
 * A game still `in_progress` this long after its bounce is looked up anyway. The fixture marks the
 * season's first N games final by Footywire's posted count (`buildFixtureMatches`), so a game called
 * off earlier in the season leaves a later, posted one `in_progress`.
 */
export const STATS_OVERDUE_MS = 4 * 60 * 60 * 1000;
/** A stored match is not re-read on the day it was played. */
export const STATS_RECHECK_AFTER_MS = 12 * 60 * 60 * 1000;
/** Bounds one pass, well inside the 5-minute pipeline limit; a longer backlog takes more passes. */
export const STATS_MAX_MATCHES = 20;

/** What one run has done so far, by `matchUid`. */
export type FetchAttempts = {
  /** When a match may be fetched again. */
  nextAttemptAt: Map<string, number>;
  /** Matches whose last fetch failed. */
  failed: Set<string>;
};

/**
 * The matches to fetch in this pass, newest first; those not stored come before rechecks. A match
 * that failed is fetched alone, so one unreadable page cannot hold the others back.
 */
export function dueMatches(input: {
  matches: readonly StartedMatch[];
  now: number;
  attempts: FetchAttempts;
  /** The day's last run also re-reads stored matches. */
  recheck: boolean;
}): StartedMatch[] {
  const { now, attempts, recheck } = input;
  const due = input.matches
    .filter((match) => {
      if (now < (attempts.nextAttemptAt.get(match.matchUid) ?? 0)) return false;
      const startedAgo = now - match.startsAt.getTime();
      if (match.stored) return recheck && startedAgo >= STATS_RECHECK_AFTER_MS;
      return match.status === 'final' || startedAgo >= STATS_OVERDUE_MS;
    })
    .sort(
      (a, b) => Number(a.stored) - Number(b.stored) || b.startsAt.getTime() - a.startsAt.getTime()
    );
  const untried = due.filter((match) => !attempts.failed.has(match.matchUid));
  return untried.length > 0 ? untried.slice(0, STATS_MAX_MATCHES) : due.slice(0, 1);
}

/** Records how a fetch of `matches` ended. A re-read match is done for this run once it succeeds. */
export function recordAttempt(
  attempts: FetchAttempts,
  matches: readonly StartedMatch[],
  outcome: { now: number; failed: boolean }
): void {
  for (const { matchUid, stored } of matches) {
    const done = stored && !outcome.failed;
    attempts.nextAttemptAt.set(matchUid, done ? Infinity : outcome.now + STATS_RETRY_MS);
    if (outcome.failed) attempts.failed.add(matchUid);
    else attempts.failed.delete(matchUid);
  }
}

export function requestedMatch(match: StartedMatch): RequestedMatch {
  return {
    matchUid: match.matchUid,
    round: match.roundNumber,
    home: match.homeTeam,
    away: match.awayTeam,
  };
}
