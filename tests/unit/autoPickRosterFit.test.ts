import { describe, expect, it } from 'vitest';

import { createAutoPickRosterFit } from '@/server/draft/domain/autoPickRosterFit';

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
