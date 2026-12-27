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
  at(25, 12, 1, 'Q2 0:40'),
  at(60, 12, 7, 'Q3 12:00'),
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

  it('counts a quarter as over at its break, before anyone scores again', () => {
    const changes = MATCH.slice(0, 3);
    const worm = scoreWorm({ changes, percentComplete: 25 }, page('live', 6, 1))!;
    expect(worm.quarters).toEqual([{ quarter: 1, score: changes[2] }]);
  });

  it('adds a newer score from the page while the match is on, never an older one', () => {
    const timeline = { changes: MATCH, percentComplete: 84 };
    expect(scores(scoreWorm(timeline, page('live', 18, 13))!.points).at(-1)).toEqual([18, 13]);
    expect(scores(scoreWorm(timeline, page('live', 12, 7))!.points).at(-1)).toEqual([12, 13]);
  });

  it('leaves out a score the feed later took back', () => {
    const changes = [at(1, 0, 0), at(5, 6, 0), at(6, 12, 0), at(7, 6, 0), at(9, 6, 6)];
    const worm = scoreWorm({ changes, percentComplete: 10 }, page('live', 6, 6))!;
    expect(scores(worm.points)).toEqual([
      [0, 0],
      [6, 0],
      [6, 6],
    ]);
    expect(worm.points[1].percentComplete).toBe(5);
  });

  it('ends on the official score, and is not drawn when the feed missed the finish', () => {
    const timeline = { changes: MATCH, percentComplete: 97 };
    expect(scoreWorm(timeline, page('final', 12, 14))).toMatchObject({ end: 100 });
    expect(scores(scoreWorm(timeline, page('final', 12, 12))!.points).at(-1)).toEqual([12, 12]);
    expect(scoreWorm(timeline, page('final', 40, 13))).toBeNull();
    expect(scoreWorm({ changes: [], percentComplete: 0 }, page('final', 40, 13))).toBeNull();
    expect(scoreWorm(timeline, null)).toBeNull();
  });

  it('does not claim a quarter score the feed was not there for', () => {
    const late = scoreWorm(
      { changes: [at(55, 40, 30), at(80, 46, 30)], percentComplete: 90 },
      page('live', 46, 30)
    )!;
    expect(late.fromStart).toBe(false);
    expect(scoreAt(late, 30)).toBeNull();
    expect(late.quarters.map(({ score }) => score?.homePoints ?? null)).toEqual([null, null, 40]);

    const gap = scoreWorm(
      { changes: [at(1, 0, 0), at(20, 6, 0), at(40, 30, 8)], percentComplete: 41 },
      page('live', 30, 8)
    )!;
    expect(gap.quarters).toEqual([{ quarter: 1, score: null }]);
  });
});
