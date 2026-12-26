import { describe, expect, it } from 'vitest';

import {
  buildLadder,
  liveFixture,
  scoreTipster,
  type TippingFixtureMatch,
  type TippingResult,
  type TippingRules,
} from './scoring';

const AWAY_RULE: TippingRules = { missedTip: 'AWAY', perfectRoundBonus: 0 };

function match(
  round: number,
  home: string,
  away: string,
  startIso: string,
  abbrs: [string, string]
): TippingFixtureMatch {
  return {
    matchUid: `2027-R${round}-${abbrs[0]}-${abbrs[1]}`,
    season: 2027,
    round,
    homeTeam: home,
    awayTeam: away,
    startTimeUtc: new Date(startIso),
  };
}

// Round 1: two games. Geelong v Hawthorn starts first, so it is the margin game.
const GEE_HAW = match(1, 'Geelong', 'Hawthorn', '2027-03-12T08:40:00Z', ['GEE', 'HAW']);
const CAR_RIC = match(1, 'Carlton', 'Richmond', '2027-03-13T08:30:00Z', ['CAR', 'RIC']);
// Round 2: one game.
const SYD_COL = match(2, 'Sydney', 'Collingwood', '2027-03-20T08:30:00Z', ['SYD', 'COL']);
const FIXTURE = [CAR_RIC, GEE_HAW, SYD_COL];

function result(
  m: TippingFixtureMatch,
  homePoints: number,
  awayPoints: number,
  status: 'FINAL' | 'ABANDONED' = 'FINAL'
): TippingResult {
  return {
    matchUid: m.matchUid,
    homeClub: m.homeTeam,
    awayClub: m.awayTeam,
    homePoints,
    awayPoints,
    status,
  };
}

const AFTER_ALL = new Date('2027-04-01T00:00:00Z');

describe('scoreTipster', () => {
  it('scores one point per correct winner and none for a wrong one', () => {
    const score = scoreTipster({
      fixture: FIXTURE,
      results: [result(GEE_HAW, 90, 70), result(CAR_RIC, 60, 80)],
      tips: [
        { matchUid: GEE_HAW.matchUid, pickedClub: 'Geelong', margin: 15 },
        { matchUid: CAR_RIC.matchUid, pickedClub: 'Carlton', margin: null },
      ],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });

    expect(score.points).toBe(1);
    expect(score.correct).toBe(1);
    const round1 = score.rounds.find((round) => round.round === 1);
    expect(round1?.picks.map((pick) => [pick.matchUid, pick.outcome])).toEqual([
      [GEE_HAW.matchUid, 'correct'],
      [CAR_RIC.matchUid, 'wrong'],
    ]);
  });

  it('gives everyone the point for a draw and voids an abandoned match', () => {
    const score = scoreTipster({
      fixture: FIXTURE,
      results: [result(GEE_HAW, 80, 80), result(CAR_RIC, 0, 0, 'ABANDONED')],
      tips: [
        { matchUid: GEE_HAW.matchUid, pickedClub: 'Hawthorn', margin: 10 },
        { matchUid: CAR_RIC.matchUid, pickedClub: 'Carlton', margin: null },
      ],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });

    expect(score.points).toBe(1);
    const outcomes = score.rounds[0]?.picks.map((pick) => pick.outcome);
    expect(outcomes).toEqual(['draw', 'void']);
    // The only played match was tipped right, so the round is perfect.
    expect(score.rounds[0]?.perfect).toBe(true);
  });

  it('reads a result stored with the clubs in the other order', () => {
    const swapped: TippingResult = {
      matchUid: '2027-R1-HAW-GEE',
      homeClub: 'Hawthorn',
      awayClub: 'Geelong',
      homePoints: 70,
      awayPoints: 90,
      status: 'FINAL',
    };
    const score = scoreTipster({
      fixture: [GEE_HAW],
      results: [swapped],
      tips: [{ matchUid: GEE_HAW.matchUid, pickedClub: 'Geelong', margin: 20 }],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    expect(score.points).toBe(1);
    expect(score.marginError).toBe(0);
  });

  it('measures the margin error from the tipped side on the round’s first match', () => {
    // Geelong won by 20. Tipping Geelong by 15 is 5 out; tipping Hawthorn by 15 is 35 out.
    const right = scoreTipster({
      fixture: FIXTURE,
      results: [result(GEE_HAW, 90, 70)],
      tips: [{ matchUid: GEE_HAW.matchUid, pickedClub: 'Geelong', margin: 15 }],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    const wrong = scoreTipster({
      fixture: FIXTURE,
      results: [result(GEE_HAW, 90, 70)],
      tips: [{ matchUid: GEE_HAW.matchUid, pickedClub: 'Hawthorn', margin: 15 }],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    expect(right.marginError).toBe(5);
    expect(wrong.marginError).toBe(35);
    expect(right.rounds[0]?.marginMatchUid).toBe(GEE_HAW.matchUid);
  });

  it('scores a tip left on the row from before a home and away swap', () => {
    // The fixture now lists Hawthorn v Geelong; the tip is still on the Geelong v Hawthorn row.
    const swapped = match(1, 'Hawthorn', 'Geelong', '2027-03-12T08:40:00Z', ['HAW', 'GEE']);
    const score = scoreTipster({
      fixture: [swapped, CAR_RIC],
      results: [result(swapped, 90, 70)],
      tips: [{ matchUid: GEE_HAW.matchUid, pickedClub: 'Hawthorn', margin: 15 }],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    expect(score.rounds[0]?.picks[0]).toMatchObject({
      pickedClub: 'Hawthorn',
      auto: false,
      outcome: 'correct',
    });
    expect(score.rounds[0]?.marginError).toBe(5);
  });

  it('applies the comp’s missed-tip rule to a started match with no tip', () => {
    const results = [result(GEE_HAW, 60, 90), result(CAR_RIC, 90, 60)];
    const away = scoreTipster({
      fixture: FIXTURE,
      results,
      tips: [],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    const home = scoreTipster({
      fixture: FIXTURE,
      results,
      tips: [],
      rules: { missedTip: 'HOME', perfectRoundBonus: 0 },
      now: AFTER_ALL,
    });
    const none = scoreTipster({
      fixture: FIXTURE,
      results,
      tips: [],
      rules: { missedTip: 'NONE', perfectRoundBonus: 0 },
      now: AFTER_ALL,
    });

    expect(away.points).toBe(1); // Hawthorn won away
    expect(home.points).toBe(1); // Carlton won at home
    expect(none.points).toBe(0);
    expect(away.rounds[0]?.picks[0]).toMatchObject({ pickedClub: 'Hawthorn', auto: true });
    expect(none.rounds[0]?.picks[0]).toMatchObject({ pickedClub: null, outcome: 'missed' });
    // A missed margin counts as a margin of zero: Hawthorn by 30 is 30 out.
    expect(away.marginError).toBe(30);
  });

  it('leaves a match that has not started open, untipped and unscored', () => {
    const beforeRound2 = new Date('2027-03-15T00:00:00Z');
    const score = scoreTipster({
      fixture: FIXTURE,
      results: [result(GEE_HAW, 90, 70), result(CAR_RIC, 90, 60)],
      tips: [],
      rules: AWAY_RULE,
      now: beforeRound2,
    });
    const round2 = score.rounds.find((round) => round.round === 2);
    expect(round2?.picks[0]).toMatchObject({ outcome: 'open', pickedClub: null, auto: false });
  });

  it('holds a started match with no result as pending, never scored', () => {
    const score = scoreTipster({
      fixture: FIXTURE,
      results: [],
      tips: [{ matchUid: GEE_HAW.matchUid, pickedClub: 'Geelong', margin: 10 }],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    expect(score.rounds[0]?.picks[0]?.outcome).toBe('pending');
    expect(score.points).toBe(0);
    expect(score.rounds[0]?.perfect).toBe(false);
  });

  it('adds the perfect-round bonus only when every played match was tipped right', () => {
    const results = [result(GEE_HAW, 90, 70), result(CAR_RIC, 90, 60), result(SYD_COL, 50, 90)];
    const score = scoreTipster({
      fixture: FIXTURE,
      results,
      tips: [
        { matchUid: GEE_HAW.matchUid, pickedClub: 'Geelong', margin: 20 },
        { matchUid: CAR_RIC.matchUid, pickedClub: 'Carlton', margin: null },
        { matchUid: SYD_COL.matchUid, pickedClub: 'Sydney', margin: 5 },
      ],
      rules: { missedTip: 'AWAY', perfectRoundBonus: 2 },
      now: AFTER_ALL,
    });
    expect(score.correct).toBe(2);
    expect(score.perfectRounds).toBe(1);
    expect(score.points).toBe(4);
  });

  it('counts the current and best streak of correct tips in match order', () => {
    const results = [result(GEE_HAW, 90, 70), result(CAR_RIC, 90, 60), result(SYD_COL, 50, 90)];
    const score = scoreTipster({
      fixture: FIXTURE,
      results,
      tips: [
        { matchUid: GEE_HAW.matchUid, pickedClub: 'Geelong', margin: 20 },
        { matchUid: CAR_RIC.matchUid, pickedClub: 'Carlton', margin: null },
        { matchUid: SYD_COL.matchUid, pickedClub: 'Sydney', margin: 5 },
      ],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    expect(score.bestStreak).toBe(2);
    expect(score.currentStreak).toBe(0);
  });

  it('gives no draw point and no perfect round to a tip the tipster never made', () => {
    const results = [result(GEE_HAW, 80, 80), result(CAR_RIC, 60, 90)];
    const none = scoreTipster({
      fixture: [GEE_HAW, CAR_RIC],
      results,
      tips: [{ matchUid: CAR_RIC.matchUid, pickedClub: 'Richmond', margin: null }],
      rules: { missedTip: 'NONE', perfectRoundBonus: 3 },
      now: AFTER_ALL,
    });
    expect(none.rounds[0]?.picks[0]?.outcome).toBe('missed');
    expect(none.points).toBe(1);

    // Under the away rule the auto tip scores, but an auto-tipped round is never perfect.
    const away = scoreTipster({
      fixture: [GEE_HAW, CAR_RIC],
      results,
      tips: [{ matchUid: CAR_RIC.matchUid, pickedClub: 'Richmond', margin: null }],
      rules: { missedTip: 'AWAY', perfectRoundBonus: 3 },
      now: AFTER_ALL,
    });
    expect(away.correct).toBe(2);
    expect(away.perfectRounds).toBe(0);
    expect(away.points).toBe(2);
  });

  it('voids the margin when the margin match is abandoned', () => {
    const score = scoreTipster({
      fixture: [GEE_HAW, CAR_RIC],
      results: [result(GEE_HAW, 0, 0, 'ABANDONED'), result(CAR_RIC, 60, 90)],
      tips: [{ matchUid: GEE_HAW.matchUid, pickedClub: 'Geelong', margin: 12 }],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    });
    expect(score.rounds[0]?.marginError).toBeNull();
    expect(score.marginError).toBe(0);
  });
});

describe('a margin whose match has left the round', () => {
  // The margin was saved on Essendon v Adelaide, then Round 1's first match, now in Round 2.
  const stray = { matchUid: '2027-R1-ESS-ADE', pickedClub: 'Essendon', margin: 15 };
  const results = [result(GEE_HAW, 90, 70), result(CAR_RIC, 60, 80)];
  const marginErrorWith = (
    tips: { matchUid: string; pickedClub: string; margin: number | null }[]
  ) =>
    scoreTipster({
      fixture: FIXTURE,
      results,
      tips: [stray, ...tips],
      rules: AWAY_RULE,
      now: AFTER_ALL,
    }).rounds[0]?.marginError;
  const on = (m: TippingFixtureMatch, pickedClub: string, margin: number | null = null) => ({
    matchUid: m.matchUid,
    pickedClub,
    margin,
  });

  it('counts on the round’s new first match', () => {
    // Geelong win by 20: 15 said.
    expect(marginErrorWith([on(GEE_HAW, 'Geelong')])).toBe(5);
  });

  it('gives way to a margin given since', () => {
    expect(marginErrorWith([on(GEE_HAW, 'Geelong', 18)])).toBe(2);
    expect(marginErrorWith([on(GEE_HAW, 'Geelong'), on(CAR_RIC, 'Richmond', 19)])).toBe(1);
  });

  it('is not added to a match the tipster never tipped', () => {
    expect(marginErrorWith([])).toBe(20);
  });
});

describe('liveFixture', () => {
  it('drops a stored match the fixture refresh stopped carrying after its start', () => {
    // The real game moved to round 2; the round 1 row was never rewritten, so it is still scheduled.
    const ghost = {
      ...match(1, 'Essendon', 'Adelaide', '2027-03-14T05:00:00Z', ['ESS', 'ADE']),
      status: 'scheduled' as const,
      lastUpdatedAt: new Date('2027-03-01T00:00:00Z'),
    };
    const played = {
      ...GEE_HAW,
      status: 'final' as const,
      lastUpdatedAt: new Date('2027-03-15T00:00:00Z'),
    };
    const upcoming = {
      ...SYD_COL,
      status: 'scheduled' as const,
      lastUpdatedAt: new Date('2027-03-01T00:00:00Z'),
    };
    const kept = liveFixture([ghost, played, upcoming]);
    expect(kept.map((m) => m.matchUid)).toEqual([played.matchUid, upcoming.matchUid]);
  });

  it('keeps a started match while no refresh has run since its start', () => {
    const late = {
      ...GEE_HAW,
      status: 'scheduled' as const,
      lastUpdatedAt: new Date('2027-03-01T00:00:00Z'),
    };
    expect(liveFixture([late])).toHaveLength(1);
  });

  it('keeps one row when home and away were flipped in the same round', () => {
    const old = {
      ...GEE_HAW,
      status: 'scheduled' as const,
      lastUpdatedAt: new Date('2027-03-01T00:00:00Z'),
    };
    const flipped = {
      ...GEE_HAW,
      matchUid: '2027-R1-HAW-GEE',
      homeTeam: 'Hawthorn',
      awayTeam: 'Geelong',
      status: 'scheduled' as const,
      lastUpdatedAt: new Date('2027-03-05T00:00:00Z'),
    };
    expect(liveFixture([old, flipped]).map((m) => m.matchUid)).toEqual(['2027-R1-HAW-GEE']);
  });
});

describe('buildLadder', () => {
  it('ranks by points, then lower margin error, and shares a place on a full tie', () => {
    const ladder = buildLadder([
      { userId: 'a', name: 'Ash', points: 10, correct: 10, marginError: 40 },
      { userId: 'b', name: 'Bo', points: 12, correct: 12, marginError: 90 },
      { userId: 'c', name: 'Cy', points: 10, correct: 10, marginError: 25 },
      { userId: 'd', name: 'Di', points: 10, correct: 10, marginError: 25 },
    ]);
    expect(ladder.map((row) => [row.userId, row.rank])).toEqual([
      ['b', 1],
      ['c', 2],
      ['d', 2],
      ['a', 4],
    ]);
  });
});
