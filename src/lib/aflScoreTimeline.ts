/**
 * How a match's score moved, worked out from the changes the live feed recorded (`AflLiveScoreChange`).
 * Pure, so it is tested without a database.
 */
import type { MatchScore } from './aflFixtureView';

export interface ScoreChange {
  readonly homePoints: number;
  readonly awayPoints: number;
  readonly homeGoals: number | null;
  readonly awayGoals: number | null;
  /** The match clock, such as "Q3 17:49" or "Half Time". */
  readonly clock: string | null;
  readonly percentComplete: number;
}

export interface ScoreTimeline {
  /** The earliest first: each score, and the score again as each quarter and break began. */
  readonly changes: readonly ScoreChange[];
  /** How far the match had got when the feed was last heard. */
  readonly percentComplete: number;
}

export const NO_TIMELINE: ScoreTimeline = { changes: [], percentComplete: 0 };

export type Quarter = 1 | 2 | 3 | 4;
const QUARTERS: readonly Quarter[] = [1, 2, 3, 4];

export interface QuarterScore {
  readonly quarter: Quarter;
  /** Null when the feed was not heard around the end of the quarter. */
  readonly score: ScoreChange | null;
}

export interface ScoreWorm {
  readonly points: readonly ScoreChange[];
  /** Where the line stops, from 0 to 100. */
  readonly end: number;
  /** False when the feed was first heard after the scoring had begun. */
  readonly fromStart: boolean;
  /** The quarters that have ended. */
  readonly quarters: readonly QuarterScore[];
}

const GOAL = 6;
const total = (score: Pick<ScoreChange, 'homePoints' | 'awayPoints'>) =>
  score.homePoints + score.awayPoints;

/** A break between quarters, such as "Half Time". */
const isBreak = ({ clock }: ScoreChange) => clock !== null && !/^Q[1-4]\b/.test(clock);

/** The quarter a clock names, else the one the match had got to. */
function quarterOf({ clock, percentComplete }: ScoreChange): Quarter {
  const named = /^Q([1-4])\b/.exec(clock ?? '')?.[1];
  const quarter = named ? Number(named) : Math.ceil(percentComplete / 25);
  return Math.min(4, Math.max(1, quarter)) as Quarter;
}

/**
 * Takes back what a later score shows was wrong. Points are never taken off a side, so a score above a
 * later one was a mistake the feed put right.
 */
function settled(changes: readonly ScoreChange[]): ScoreChange[] {
  const kept: ScoreChange[] = [];
  for (const change of [...changes].reverse()) {
    const next = kept.at(-1) ?? change;
    const homePoints = Math.min(change.homePoints, next.homePoints);
    const awayPoints = Math.min(change.awayPoints, next.awayPoints);
    kept.push({
      ...change,
      homePoints,
      awayPoints,
      homeGoals: homePoints === change.homePoints ? change.homeGoals : null,
      awayGoals: awayPoints === change.awayPoints ? change.awayGoals : null,
    });
  }
  return kept.reverse();
}

/**
 * The feed saw a quarter end if it gave the score in the break, or the same score as the next quarter
 * began. Otherwise a score may have been missed.
 */
function quarterScores(points: readonly ScoreChange[], over: boolean): QuarterScore[] {
  const latest = points.at(-1)!;
  const ended = over ? 4 : isBreak(latest) ? quarterOf(latest) : quarterOf(latest) - 1;
  return QUARTERS.filter((quarter) => quarter <= ended).map((quarter) => {
    const played = points.filter((point) => quarterOf(point) <= quarter).length;
    const before = points.at(played - 1)!;
    const after = points.at(played);
    const seen =
      played > 0 && (quarter === 4 || isBreak(before) || (after && total(after) === total(before)));
    return { quarter, score: seen ? before : null };
  });
}

/** How much of a match the feed must have followed for its last minutes to be taken as seen. */
const NEAR_THE_END = 95;

/**
 * The graph of a match, or null when there is nothing true to draw: no change recorded, or the feed
 * stopped well before the end. `score` is the one on the page, which can be ahead of the record.
 */
export function scoreWorm(timeline: ScoreTimeline, score: MatchScore | null): ScoreWorm | null {
  if (!score || score.homePoints === null || score.awayPoints === null) return null;
  const recorded = timeline.changes.at(-1);
  if (!recorded) return null;
  const over = score.state === 'final' || score.state === 'full-time';
  const end = over
    ? 100
    : Math.min(99, Math.max(timeline.percentComplete, recorded.percentComplete));
  const { homePoints, awayPoints } = score;
  const same = homePoints === recorded.homePoints && awayPoints === recorded.awayPoints;
  if (score.state === 'final') {
    const missed =
      Math.abs(homePoints - recorded.homePoints) + Math.abs(awayPoints - recorded.awayPoints);
    if (timeline.percentComplete < NEAR_THE_END || missed > GOAL) return null;
  }
  // While it is played the two are read a moment apart, and only the higher score is the newer one.
  const ahead = homePoints >= recorded.homePoints && awayPoints >= recorded.awayPoints;
  const points = settled(
    same || (!over && !ahead)
      ? timeline.changes
      : [
          ...timeline.changes,
          {
            homePoints,
            awayPoints,
            homeGoals: score.goals?.home ?? null,
            awayGoals: score.goals?.away ?? null,
            clock: score.clock,
            percentComplete: end,
          },
        ]
  );
  const fromStart = total(points[0]) <= GOAL && quarterOf(points[0]) === 1;
  return { points, end, fromStart, quarters: quarterScores(points, over) };
}

/** The score at a point in the match. Null before the first one recorded. */
export function scoreAt(worm: ScoreWorm, percent: number): ScoreChange | null {
  const found = worm.points.filter((point) => point.percentComplete <= percent).at(-1);
  if (found || !worm.fromStart) return found ?? null;
  return {
    homePoints: 0,
    awayPoints: 0,
    homeGoals: 0,
    awayGoals: 0,
    clock: null,
    percentComplete: 0,
  };
}

/** The furthest each side was in front. */
export function biggestLeads(worm: ScoreWorm): { readonly home: number; readonly away: number } {
  const margins = worm.points.map((point) => point.homePoints - point.awayPoints);
  return { home: Math.max(0, ...margins), away: Math.max(0, ...margins.map((m) => -m)) };
}
