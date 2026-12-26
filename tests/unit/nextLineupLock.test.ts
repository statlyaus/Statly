import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { normalizeCompetitionRules } from '@/server/leagues/competitionRules';
import { resolveNextLineupLock } from '@/server/leagues/lineupService';

const thursday = normalizeCompetitionRules({ lockPolicy: 'THURSDAY_7PM_AEST' }, 'goals');
const oneByOne = normalizeCompetitionRules({ lockPolicy: 'INDIVIDUAL_GAME_START' }, 'goals');
const round = (number: number, startsAt: string | null, status = 'SCHEDULED') => ({
  round: number,
  status,
  lockedAt: null,
  startsAt: startsAt ? new Date(startsAt) : null,
  fallbackLockAt: null,
});
// Friday night games, 7:40 pm Sydney time.
const rounds = [
  round(1, '2027-03-19T08:40:00.000Z', 'FINAL'),
  round(2, '2027-03-26T08:40:00.000Z'),
  round(3, '2027-04-02T08:40:00.000Z'),
];
const monday = new Date('2027-03-22T00:00:00.000Z');

describe('resolveNextLineupLock', () => {
  it('gives the Thursday lock of the first round still open', () => {
    expect(resolveNextLineupLock(thursday, rounds, monday)).toEqual({
      round: 2,
      at: new Date('2027-03-25T08:00:00.000Z'),
      wholeRound: true,
    });
  });

  it('moves to the next round the moment one locks', () => {
    const lock = resolveNextLineupLock(thursday, rounds, new Date('2027-03-25T08:00:00.000Z'));
    expect(lock?.round).toBe(3);
  });

  it('gives the first game when players lock one by one, unless the round has a deadline', () => {
    expect(resolveNextLineupLock(oneByOne, rounds, monday)).toEqual({
      round: 2,
      at: rounds[1].startsAt,
      wholeRound: false,
    });
    const deadline = new Date('2027-03-24T09:00:00.000Z');
    expect(
      resolveNextLineupLock(oneByOne, [{ ...rounds[1], fallbackLockAt: deadline }], monday)
    ).toEqual({ round: 2, at: deadline, wholeRound: true });
  });

  it('gives the first game when the round deadline falls after it', () => {
    const late = { ...rounds[1], fallbackLockAt: new Date('2027-03-27T02:00:00.000Z') };
    expect(resolveNextLineupLock(oneByOne, [late], monday)).toEqual({
      round: 2,
      at: rounds[1].startsAt,
      wholeRound: false,
    });
  });

  it('skips a round with no matchups, but never a round whose time is not known', () => {
    const bye = round(2, '2027-03-26T08:40:00.000Z', 'NO_MATCHUP');
    expect(resolveNextLineupLock(thursday, [bye, rounds[2]], monday)?.round).toBe(3);
    expect(resolveNextLineupLock(thursday, [round(2, null), rounds[2]], monday)).toBeNull();
  });

  it('gives nothing once every round has locked', () => {
    expect(resolveNextLineupLock(thursday, rounds, new Date('2027-09-01T00:00:00Z'))).toBeNull();
  });
});
