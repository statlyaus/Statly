import { describe, expect, it } from 'vitest';

import { sumOnFieldAverages } from './lineupTotals';

const columns = [
  { key: 'goals', format: 'number' },
  { key: 'disposalEffPct', format: 'percentage' },
  { key: 'timeOnGroundPct', format: 'percentage' },
] as const;

const playersById = {
  a: {
    gamesPlayed: 10,
    values: { goals: 1.5, disposalEffPct: 80, timeOnGroundPct: 90 },
    ratioInputs: { disposalEffPct: { numerator: 20, denominator: 25 } },
  },
  b: {
    gamesPlayed: 10,
    values: { goals: 2, disposalEffPct: 50, timeOnGroundPct: 70 },
    ratioInputs: { disposalEffPct: { numerator: 5, denominator: 10 } },
  },
  sub: {
    gamesPlayed: 10,
    values: { goals: 9, disposalEffPct: 10, timeOnGroundPct: 50 },
    ratioInputs: { disposalEffPct: { numerator: 1, denominator: 10 } },
  },
  unplayed: { gamesPlayed: 0, values: { goals: null } },
};

describe('sumOnFieldAverages', () => {
  it('adds up counts, pools DE% by volume and leaves out the interchange', () => {
    expect(
      sumOnFieldAverages(
        columns,
        [
          { playerId: 'a', slot: 'MID' },
          { playerId: 'b', slot: 'FWD' },
          { playerId: 'unplayed', slot: 'DEF' },
          { playerId: 'not-in-the-dataset', slot: 'RUC' },
          { playerId: 'sub', slot: 'INTERCHANGE' },
        ],
        playersById
      )
      // 25 effective disposals from 35; other percentages have no total.
    ).toEqual([3.5, (25 / 35) * 100, null]);
  });

  it('has no total, rather than a zero, when nobody on the field has a number', () => {
    expect(
      sumOnFieldAverages(columns, [{ playerId: 'unplayed', slot: 'MID' }], playersById)
    ).toEqual([null, null, null]);
  });
});
