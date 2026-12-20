import { describe, expect, it } from 'vitest';

import { evaluateGauntlet } from './gauntlet';
import type { TippingFixtureRow } from './fixture';
import type { TippingResult } from './scoring';

const UPDATED = new Date('2026-01-01T00:00:00Z');

const FIXTURE: TippingFixtureRow[] = [
  {
    matchUid: '2026-R1-SYD-GEE',
    season: 2026,
    round: 1,
    homeTeam: 'Sydney',
    awayTeam: 'Geelong',
    venue: 'S.C.G.',
    startTimeUtc: new Date('2026-03-19T08:30:00Z'),
    status: 'final',
    lastUpdatedAt: UPDATED,
  },
  {
    matchUid: '2026-R2-CAR-COL',
    season: 2026,
    round: 2,
    homeTeam: 'Carlton',
    awayTeam: 'Collingwood',
    venue: 'M.C.G.',
    startTimeUtc: new Date('2026-03-26T08:30:00Z'),
    status: 'final',
    lastUpdatedAt: UPDATED,
  },
  {
    matchUid: '2026-R3-HAW-BRI',
    season: 2026,
    round: 3,
    homeTeam: 'Hawthorn',
    awayTeam: 'Brisbane Lions',
    venue: 'M.C.G.',
    startTimeUtc: new Date('2026-04-02T08:30:00Z'),
    status: 'scheduled',
    lastUpdatedAt: UPDATED,
  },
];

describe('evaluateGauntlet', () => {
  it('survives wins and draws and tracks used clubs', () => {
    const results: TippingResult[] = [
      {
        matchUid: '2026-R1-SYD-GEE',
        homeClub: 'Sydney',
        awayClub: 'Geelong',
        homePoints: 95,
        awayPoints: 80,
        status: 'FINAL',
      },
      {
        matchUid: '2026-R2-CAR-COL',
        homeClub: 'Carlton',
        awayClub: 'Collingwood',
        homePoints: 82,
        awayPoints: 82,
        status: 'FINAL',
      },
    ];

    const evaluation = evaluateGauntlet({
      fixture: FIXTURE,
      results,
      picks: [
        { round: 1, matchUid: '2026-R1-SYD-GEE', pickedClub: 'Sydney' },
        { round: 2, matchUid: '2026-R2-CAR-COL', pickedClub: 'Carlton' },
      ],
      now: new Date('2026-03-30T00:00:00Z'),
    });

    expect(evaluation.alive).toBe(true);
    expect(evaluation.roundsSurvived).toBe(2);
    expect(evaluation.usedClubs).toEqual({ Sydney: 1, Carlton: 2 });
    expect(evaluation.history.map((h) => h.outcome)).toEqual(['survived', 'survived']);
  });

  it('eliminates on a loss with a clear reason', () => {
    const results: TippingResult[] = [
      {
        matchUid: '2026-R1-SYD-GEE',
        homeClub: 'Sydney',
        awayClub: 'Geelong',
        homePoints: 70,
        awayPoints: 90,
        status: 'FINAL',
      },
    ];

    const evaluation = evaluateGauntlet({
      fixture: FIXTURE,
      results,
      picks: [{ round: 1, matchUid: '2026-R1-SYD-GEE', pickedClub: 'Sydney' }],
      now: new Date('2026-03-22T00:00:00Z'),
    });

    expect(evaluation.alive).toBe(false);
    expect(evaluation.eliminatedRound).toBe(1);
    expect(evaluation.eliminatedReason).toContain('Sydney lost to Geelong');
  });

  it('eliminates when a round finishes with no Gauntlet pick', () => {
    const evaluation = evaluateGauntlet({
      fixture: FIXTURE,
      results: [],
      picks: [],
      now: new Date('2026-03-22T00:00:00Z'),
    });

    expect(evaluation.alive).toBe(false);
    expect(evaluation.eliminatedRound).toBe(1);
    expect(evaluation.history[0]?.outcome).toBe('missed');
  });

  it('does not burn a club when its match is abandoned', () => {
    const results: TippingResult[] = [
      {
        matchUid: '2026-R1-SYD-GEE',
        homeClub: 'Sydney',
        awayClub: 'Geelong',
        homePoints: null,
        awayPoints: null,
        status: 'ABANDONED',
      },
    ];

    const evaluation = evaluateGauntlet({
      fixture: FIXTURE,
      results,
      picks: [{ round: 1, matchUid: '2026-R1-SYD-GEE', pickedClub: 'Sydney' }],
      now: new Date('2026-03-22T00:00:00Z'),
    });

    expect(evaluation.alive).toBe(true);
    expect(evaluation.usedClubs).toEqual({});
    expect(evaluation.history[0]?.outcome).toBe('void');
  });
});
