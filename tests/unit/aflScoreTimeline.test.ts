import { describe, expect, it } from 'vitest';

import type { MatchScore } from '@/lib/aflFixtureView';
import { biggestLeads, scoreAt, scoreWorm, type ScoreChange } from '@/lib/aflScoreTimeline';

const at = (percent: number, home: number, away: number, clock?: string): ScoreChange => ({
  homePoints: home,
  awayPoints: away,
  homeGoals: null,
  awayGoals: null,
  clock: clock ?? null,
  percentComplete: percent,
});
const page = (state: MatchScore['state'], home: number, away: number): MatchScore => ({
  state,
  homePoints: home,
  awayPoints: away,
  clock: null,
});
const scores = (points: readonly ScoreChange[] = []) =>
  points.map(({ homePoints, awayPoints }) => [homePoints, awayPoints]);

const MATCH = [
  at(1, 0, 0, 'Q1 0:05'),
  at(5, 6, 0, 'Q1 5:10'),
  at(20, 6, 1, 'Q1 24:00'),
  at(25, 6, 1, 'Quarter Time'),
  at(25, 6, 1, 'Q2 0:01'),
  at(26, 12, 1, 'Q2 0:40'),
  at(50, 12, 1, 'Q3 0:02'),
  at(60, 12, 7, 'Q3 12:00'),
  at(75, 12, 7, '3/4 Time'),
  at(80, 12, 13, 'Q4 6:00'),
];

describe('the score worm', () => {
  it('follows a match being played, and gives the score at the end of each quarter so far', () => {
    const worm = scoreWorm({ changes: MATCH, percentComplete: 84 }, page('live', 12, 13))!;
    expect(worm).toMatchObject({ end: 84, fromStart: true });
    expect(worm.quarters.map(({ quarter, score }) => [quarter, score?.homePoints])).toEqual([
      [1, 6],
      [2, 12],
      [3, 12],
    ]);
    expect(biggestLeads(worm)).toEqual({ home: 11, away: 1 });
    expect(scores([scoreAt(worm, 59)!])).toEqual([[12, 1]]);
  });

  it('counts a quarter as over at its break, not in time on', () => {
    const quarters = (length: number) =>
      scoreWorm({ changes: MATCH.slice(0, length), percentComplete: 25 }, page('live', 6, 1))!
        .quarters;
    expect(quarters(3)).toEqual([]);
    expect(quarters(4)).toEqual([{ quarter: 1, score: MATCH[3] }]);
  });

  it('adds a newer score from the page while the match is on, never an older one', () => {
    const timeline = { changes: MATCH, percentComplete: 84 };
    expect(scores(scoreWorm(timeline, page('live', 18, 13))!.points).at(-1)).toEqual([18, 13]);
    expect(scores(scoreWorm(timeline, page('live', 12, 7))!.points).at(-1)).toEqual([12, 13]);
  });

  it('takes back a score the feed later put right, and keeps the rest', () => {
    const changes = [at(1, 0, 0), at(5, 6, 0), at(6, 12, 0), at(7, 6, 0), at(9, 6, 6)];
    const worm = scoreWorm({ changes, percentComplete: 10 }, page('live', 6, 6))!;
    expect(scores([scoreAt(worm, 5)!, scoreAt(worm, 6)!])).toEqual([
      [6, 0],
      [6, 0],
    ]);
    const corrected = scoreWorm({ changes: MATCH, percentComplete: 100 }, page('final', 12, 12))!;
    expect(biggestLeads(corrected)).toEqual({ home: 11, away: 0 });
  });

  it('ends on the official score, and is not drawn when the feed missed the finish', () => {
    const timeline = { changes: MATCH, percentComplete: 97 };
    expect(scoreWorm(timeline, page('final', 12, 14))).toMatchObject({ end: 100 });
    expect(scores(scoreWorm(timeline, page('final', 12, 12))!.points).at(-1)).toEqual([12, 12]);
    expect(scoreWorm(timeline, page('final', 40, 13))).toBeNull();
    // Close to the last score heard, but heard long before the end.
    expect(scoreWorm({ changes: MATCH, percentComplete: 80 }, page('final', 18, 13))).toBeNull();
    expect(scoreWorm({ changes: [], percentComplete: 0 }, page('final', 40, 13))).toBeNull();
    expect(scoreWorm(timeline, null)).toBeNull();
  });

  it('does not claim a quarter score the feed was not there for', () => {
    const known = (changes: ScoreChange[], home: number, away: number) =>
      scoreWorm({ changes, percentComplete: 90 }, page('live', home, away))!.quarters.map(
        ({ score }) => score?.homePoints ?? null
      );
    const late = [at(55, 40, 30, 'Q3 6:00'), at(75, 40, 30, 'Q4 0:01')];
    expect(known(late, 40, 30)).toEqual([null, null, 40]);
    // One goal, kicked at some time while the feed was down across half time.
    const gap = [at(1, 0, 0, 'Q1 0:05'), at(25, 0, 0, 'Q2 0:01'), at(55, 6, 0, 'Q3 6:00')];
    expect(known(gap, 6, 0)).toEqual([0, null]);

    const worm = scoreWorm({ changes: late, percentComplete: 90 }, page('live', 40, 30))!;
    expect(worm.fromStart).toBe(false);
    expect(scoreAt(worm, 30)).toBeNull();
  });
});
