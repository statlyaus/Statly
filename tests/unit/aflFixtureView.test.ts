import { describe, expect, it } from 'vitest';

import {
  matchScore,
  roundByes,
  roundInFocus,
  roundTimesSet,
  type StoredLiveScore,
} from '@/lib/aflFixtureView';

const START = new Date('2027-03-17T08:30:00Z');
const after = (minutes: number) => new Date(START.getTime() + minutes * 60_000);
const live = (over: Partial<StoredLiveScore> = {}): StoredLiveScore => ({
  homePoints: 40,
  awayPoints: 38,
  homeGoals: 6,
  awayGoals: 5,
  clock: 'Q3 17:49',
  percentComplete: 64,
  checkedAt: after(90),
  ...over,
});

describe('matchScore', () => {
  it('shows a live score with its clock, and says when it has gone quiet', () => {
    expect(matchScore(START, null, live(), after(91))).toEqual({
      state: 'live',
      homePoints: 40,
      awayPoints: 38,
      clock: 'Q3 17:49',
      goals: { home: 6, away: 5 },
    });
    expect(matchScore(START, null, live({ awayGoals: null }), after(91))).not.toHaveProperty(
      'goals'
    );
    expect(matchScore(START, null, live(), after(94))?.state).toBe('delayed');
  });

  it('calls a finished feed full time, however old, until the official result replaces it', () => {
    const finished = live({ percentComplete: 100 });
    expect(matchScore(START, null, finished, after(600))?.state).toBe('full-time');
    expect(
      matchScore(START, { status: 'FINAL', homePoints: 81, awayPoints: 80 }, finished, after(600))
    ).toEqual({ state: 'final', homePoints: 81, awayPoints: 80, clock: null });
  });

  it('shows no score before the bounce, without a feed, or for an abandoned match', () => {
    const waiting = live({ homePoints: 0, awayPoints: 0, percentComplete: 0 });
    expect(matchScore(START, null, waiting, after(-5))).toBeNull();
    expect(matchScore(START, null, null, after(30))).toBeNull();
    expect(
      matchScore(
        START,
        { status: 'ABANDONED', homePoints: null, awayPoints: null },
        live(),
        after(91)
      )
    ).toEqual({ state: 'abandoned', homePoints: null, awayPoints: null, clock: null });
  });
});

describe('roundTimesSet', () => {
  it('is false when a full round is listed on one stand-in day', () => {
    // Squiggle's 2027 Round 17 listing: every match on Monday 5 July, noon to 2 pm.
    const standIn = [0, 0, 0, 0, 0, 0, 30, 120, 120].map(
      (minutes) => new Date(Date.parse('2027-07-05T02:00:00Z') + minutes * 60_000)
    );
    expect(roundTimesSet(standIn)).toBe(false);
  });

  it('is true for a round spread over days, and for finals on one day', () => {
    expect(roundTimesSet([0, 1, 2, 3, 3, 3, 4, 4, 4].map((day) => after(day * 1440)))).toBe(true);
    expect(roundTimesSet([START])).toBe(true);
  });
});

describe('roundByes', () => {
  const pairs = (round: number, clubs: string[]) =>
    clubs.flatMap((club, index) =>
      index % 2 === 0 ? [{ round, homeTeam: club, awayTeam: clubs[index + 1] }] : []
    );
  const clubs = 'ABCDEFGHIJKL'.split('');

  it('names the clubs with no match, and none in finals', () => {
    const season = [...pairs(1, clubs), ...pairs(2, clubs.slice(0, 10)), ...pairs(3, ['A', 'B'])];
    expect(roundByes(season, 1)).toEqual([]);
    expect(roundByes(season, 2)).toEqual(['K', 'L']);
    expect(roundByes(season, 3)).toEqual([]);
  });
});

describe('roundInFocus', () => {
  const season = [
    { round: 1, startTimeUtc: START },
    { round: 2, startTimeUtc: after(7 * 1440) },
  ];
  it('stays on a round until its last match has had time to finish', () => {
    expect(roundInFocus(season, after(-100_000))).toBe(1);
    expect(roundInFocus(season, after(200))).toBe(1);
    expect(roundInFocus(season, after(300))).toBe(2);
    expect(roundInFocus(season, after(30 * 1440))).toBe(2);
    expect(roundInFocus([], START)).toBeNull();
  });
});
