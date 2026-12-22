import { describe, expect, it } from 'vitest';

import { resolveGrandFinalChampion } from '@/server/leagues/seasonChampion';

const drawn = {
  status: 'FINAL',
  homeMemberId: 'home',
  awayMemberId: 'away',
  winnerMemberId: null,
};

describe('resolveGrandFinalChampion', () => {
  it.each([
    ['the home team', ['home', 'other', 'away'], 'home'],
    ['the away team', ['away', 'other', 'home'], 'away'],
  ])('gives a drawn Grand Final to the higher seed: %s', (_label, seeds, memberId) => {
    expect(resolveGrandFinalChampion(drawn, seeds)).toEqual({ outcome: 'HIGHER_SEED', memberId });
  });

  it.each([
    ['no seeds', null],
    ['no seed for the home team', ['away', 'other']],
    ['no seed for the away team', ['home', 'other']],
  ])('names no one for a drawn Grand Final with %s', (_label, seeds) => {
    expect(resolveGrandFinalChampion(drawn, seeds)).toEqual({
      outcome: 'GRAND_FINAL_DRAWN',
      memberId: null,
    });
  });

  it('gives a decided Grand Final to its winner, whatever the seeds', () => {
    expect(
      resolveGrandFinalChampion({ ...drawn, winnerMemberId: 'away' }, ['home', 'away'])
    ).toEqual({ outcome: 'GRAND_FINAL_WINNER', memberId: 'away' });
  });

  it.each([
    ['missing', null],
    ['not final', { ...drawn, status: 'LIVE' }],
    ['short of a finalist', { ...drawn, awayMemberId: null }],
  ])('names no one when the Grand Final is %s', (_label, grandFinal) => {
    expect(resolveGrandFinalChampion(grandFinal, ['home', 'away'])).toEqual({
      outcome: 'GRAND_FINAL_NOT_PLAYED',
      memberId: null,
    });
  });
});
