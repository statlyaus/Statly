/**
 * What the public fixture shows, worked out from stored rows. Pure, so it is tested without a
 * database. `src/server/aflFixture/loadFixture.ts` reads the rows.
 */

export type MatchScoreState = 'live' | 'delayed' | 'full-time' | 'final' | 'abandoned';

export interface MatchScore {
  readonly state: MatchScoreState;
  /** Null only for an abandoned match. */
  readonly homePoints: number | null;
  readonly awayPoints: number | null;
  /** The match clock, such as "Q3 17:49". Only while the match is played. */
  readonly clock: string | null;
  /** Goals so far, where the live feed gives them. Behinds are the points left over. */
  readonly goals?: { readonly home: number; readonly away: number };
}

export interface FixtureMatchView {
  readonly matchUid: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly venue: string;
  readonly startTimeUtc: string;
  readonly score: MatchScore | null;
}

export interface FixtureRoundView {
  readonly season: number;
  readonly round: number;
  /** The week of the finals, from 1. Not set for a home and away round. */
  readonly finalsWeek?: number | null;
  /** False while the AFL has set who plays but not when. */
  readonly timesSet: boolean;
  readonly matches: readonly FixtureMatchView[];
}

export interface StoredLiveScore {
  readonly homePoints: number;
  readonly awayPoints: number;
  readonly homeGoals: number | null;
  readonly awayGoals: number | null;
  readonly clock: string | null;
  readonly percentComplete: number;
  readonly checkedAt: Date;
}

export interface StoredResult {
  readonly status: 'FINAL' | 'ABANDONED';
  readonly homePoints: number | null;
  readonly awayPoints: number | null;
}

/** A score nobody has vouched for in this long is shown as delayed. The feed is checked each minute. */
export const LIVE_SCORE_STALE_MS = 3 * 60_000;

/** The official result once there is one, else the score from the live feed, else nothing. */
export function matchScore(
  startTimeUtc: Date,
  result: StoredResult | null,
  live: StoredLiveScore | null,
  now: Date
): MatchScore | null {
  if (result?.status === 'ABANDONED') {
    return { state: 'abandoned', homePoints: null, awayPoints: null, clock: null };
  }
  if (result && result.homePoints !== null && result.awayPoints !== null) {
    const { homePoints, awayPoints } = result;
    return { state: 'final', homePoints, awayPoints, clock: null };
  }
  if (!live || (startTimeUtc > now && live.percentComplete === 0)) return null;
  const { homePoints, awayPoints } = live;
  if (live.percentComplete >= 100) {
    return { state: 'full-time', homePoints, awayPoints, clock: null };
  }
  const stale = now.getTime() - live.checkedAt.getTime() > LIVE_SCORE_STALE_MS;
  return {
    state: stale ? 'delayed' : 'live',
    homePoints,
    awayPoints,
    clock: live.clock,
    ...(live.homeGoals !== null && live.awayGoals !== null
      ? { goals: { home: live.homeGoals, away: live.awayGoals } }
      : {}),
  };
}

/** The same score with its numbers left out, for a visitor who has not watched the match yet. */
export function withoutPoints(score: MatchScore | null): MatchScore | null {
  return score && { state: score.state, homePoints: null, awayPoints: null, clock: score.clock };
}

/** Finals weeks have at most four matches, which can share a day; a full round never does. */
const SMALLEST_FULL_ROUND = 5;

const melbourneDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' });

/**
 * Whether a round has real days and times. The AFL announces late rounds as match-ups only, and the
 * sources then list every match on one stand-in day, which a full round is never played on.
 */
export function roundTimesSet(startTimes: readonly Date[]): boolean {
  if (startTimes.length < SMALLEST_FULL_ROUND) return true;
  return new Set(startTimes.map((start) => melbourneDay.format(start))).size > 1;
}

/** The season's clubs with no match in the round, by name. Finals have no byes. */
export function roundByes(
  seasonMatches: readonly { round: number; homeTeam: string; awayTeam: string }[],
  round: number
): string[] {
  const playing = new Set<string>();
  const clubs = new Set<string>();
  for (const match of seasonMatches) {
    for (const club of [match.homeTeam, match.awayTeam]) {
      clubs.add(club);
      if (match.round === round) playing.add(club);
    }
  }
  if (playing.size < SMALLEST_FULL_ROUND * 2) return [];
  return [...clubs]
    .filter((club) => !playing.has(club))
    .sort((a, b) => a.localeCompare(b, 'en-AU'));
}

/** "M.C.G." as fans write it, "MCG". */
export const venueLabel = (venue: string) => venue.replace(/\b([A-Z])\./g, '$1');

/** Longer than any match, so a match this old has finished. */
export const MATCH_OVER_AFTER_MS = 4 * 3_600_000;

/**
 * How long after its start a match's score is still sent to open pages. The home page can be a day old
 * when it is read, and must still find the results of the matches it shows.
 */
export const RECENT_SCORES_MS = 48 * 3_600_000;

/** The first round with a match still to finish, or the last round once the season is over. */
export function roundInFocus(
  matches: readonly { round: number; startTimeUtc: Date }[],
  now: Date
): number | null {
  const open = matches
    .filter((match) => match.startTimeUtc.getTime() + MATCH_OVER_AFTER_MS > now.getTime())
    .sort((a, b) => a.startTimeUtc.getTime() - b.startTimeUtc.getTime())[0];
  if (open) return open.round;
  return matches.length > 0 ? Math.max(...matches.map((match) => match.round)) : null;
}

export type MatchPhase = 'playing' | 'to-come' | 'over';

/**
 * Where a match is up to. One that must have finished by now is over, even if its last score is a
 * delayed one or there is none.
 */
export function matchPhase(
  match: { readonly startTimeUtc: string },
  score: MatchScore | null,
  nowMs: number | null
): MatchPhase {
  if (score?.state === 'live') return 'playing';
  if (score && score.state !== 'delayed') return 'over';
  const mustBeOver =
    nowMs !== null && nowMs >= Date.parse(match.startTimeUtc) + MATCH_OVER_AFTER_MS;
  if (mustBeOver) return 'over';
  return score ? 'playing' : 'to-come';
}

/** Matches being played, then those to come, then the finished ones with the latest first. */
export function byPhase<Match extends { readonly startTimeUtc: string }>(
  matches: readonly Match[],
  phaseOf: (match: Match) => MatchPhase
): Match[] {
  const rank: Record<MatchPhase, number> = { playing: 0, 'to-come': 1, over: 2 };
  return [...matches].sort((a, b) => {
    const phase = phaseOf(a);
    const inTime = Date.parse(a.startTimeUtc) - Date.parse(b.startTimeUtc);
    return rank[phase] - rank[phaseOf(b)] || (phase === 'over' ? -inTime : inTime);
  });
}
