import { describe, expect, it } from 'vitest';

import {
  assignRosterSpots,
  createAutoPickRosterFit,
} from '@/server/draft/domain/autoPickRosterFit';

const limits = { DEF: 2, MID: 2, RUC: 1, FWD: 2, BENCH: 1 };

describe('createAutoPickRosterFit', () => {
  it('takes any position on an empty roster', () => {
    const fits = createAutoPickRosterFit(limits, []);
    expect(['DEF', 'MID', 'RUC', 'FWD'].every((position) => fits(position))).toBe(true);
  });

  it('puts a second ruck on the bench, then refuses a third', () => {
    expect(createAutoPickRosterFit(limits, ['RUC'])('RUC')).toBe(true);
    expect(createAutoPickRosterFit(limits, ['RUC', 'RUC'])('RUC')).toBe(false);
    expect(createAutoPickRosterFit(limits, ['RUC', 'RUC'])('DEF')).toBe(true);
  });

  it('moves a dual-position player to make room', () => {
    const noBench = { ...limits, BENCH: 0 };
    // DEF/MID slides into MID, so a second pure defender still fits in DEF.
    expect(createAutoPickRosterFit(noBench, ['DEF/MID', 'DEF'])('DEF')).toBe(true);
    // Both DEF spots and one MID spot are now taken: one more MID fits, a third defender does not.
    const fits = createAutoPickRosterFit(noBench, ['DEF/MID', 'DEF', 'DEF']);
    expect(fits('DEF')).toBe(false);
    expect(fits('MID')).toBe(true);
  });

  it('refuses a player with no listed position once the bench is full', () => {
    expect(createAutoPickRosterFit(limits, [])(null)).toBe(true);
    expect(createAutoPickRosterFit(limits, [null])(null)).toBe(false);
  });

  it('ignores drafted players who fit nowhere after the limits changed', () => {
    const fits = createAutoPickRosterFit({ DEF: 1, MID: 0, RUC: 0, FWD: 0, BENCH: 0 }, ['MID']);
    expect(fits('DEF')).toBe(true);
    expect(fits('MID')).toBe(false);
  });
});

describe('assignRosterSpots', () => {
  it('spills overflow from filled positions onto the bench without exceeding position limits', () => {
    const standard = { DEF: 5, MID: 7, RUC: 2, FWD: 4, BENCH: 4 };
    const drafted = [
      'RUC',
      'RUC',
      'RUC',
      'RUC', // 2 fill RUC, 2 spill to BENCH
      'DEF',
      'DEF',
      'DEF',
      'DEF',
      'DEF',
      'DEF', // 5 fill DEF, 1 spills to BENCH
      'MID',
      'MID',
      'MID',
      'MID',
      'MID',
      'MID',
      'MID',
      'MID', // 7 fill MID, 1 spills to BENCH
    ];
    const allocation = assignRosterSpots(standard, drafted);

    expect(allocation.counts).toEqual({ DEF: 5, MID: 7, RUC: 2, FWD: 0, BENCH: 4 });
    expect(allocation.benchFull).toBe(true);
    expect(allocation.unfilledPositions).toEqual(['FWD']);
    expect(allocation.assignments.filter((spot) => spot === 'BENCH')).toHaveLength(4);

    // Once bench is full, only FWD (or DPP including FWD) can be drafted.
    const fits = createAutoPickRosterFit(standard, drafted);
    expect(fits('DEF')).toBe(false);
    expect(fits('MID')).toBe(false);
    expect(fits('RUC')).toBe(false);
    expect(fits('FWD')).toBe(true);
    expect(fits('MID/FWD')).toBe(true);
  });

  it('flexes dual-position players into open starting slots rather than double-counting or benching them', () => {
    const standard = { DEF: 5, MID: 7, RUC: 2, FWD: 4, BENCH: 4 };
    const drafted = ['MID', 'MID', 'MID', 'MID', 'MID', 'MID', 'MID', 'MID/FWD', 'MID/FWD'];
    const allocation = assignRosterSpots(standard, drafted);

    expect(allocation.counts).toEqual({ DEF: 0, MID: 7, RUC: 0, FWD: 2, BENCH: 0 });
    expect(allocation.benchFull).toBe(false);
  });
});
