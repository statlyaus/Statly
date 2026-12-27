import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { normalizeCompetitionRules } from './competitionRules';
import { dueLineupReminders, findLineupProblems, lineupReminderCopy } from './lineupReminders';

const START = new Date('2026-04-03T08:30:00Z');
const before = (hours: number) => new Date(START.getTime() - hours * 60 * 60 * 1000);
const round = (overrides: object = {}) => ({
  round: 3,
  aflRound: 3,
  status: 'SCHEDULED',
  lockedAt: null,
  startsAt: START,
  fallbackLockAt: null,
  ...overrides,
});
const rules = (lockPolicy: 'INDIVIDUAL_GAME_START' | 'THURSDAY_7PM_AEST') =>
  normalizeCompetitionRules({ lockPolicy }, 'goals');
const byGame = rules('INDIVIDUAL_GAME_START');

describe('dueLineupReminders', () => {
  it('is quiet until the day before, then sends one stage at a time', () => {
    expect(dueLineupReminders(byGame, [round()], before(25))).toEqual([]);
    expect(dueLineupReminders(byGame, [round()], before(20))).toMatchObject([
      { round: 3, stage: 'DAY_BEFORE', at: START, wholeRound: false },
    ]);
    expect(dueLineupReminders(byGame, [round()], before(1.5))).toMatchObject([
      { stage: 'LAST_CALL' },
    ]);
  });

  it('keeps checking a round under way only when players lock one by one', () => {
    const during = before(-5);
    expect(dueLineupReminders(byGame, [round()], during)).toMatchObject([
      { round: 3, stage: 'BEFORE_GAME' },
    ]);
    expect(dueLineupReminders(rules('THURSDAY_7PM_AEST'), [round()], during)).toEqual([]);
    expect(dueLineupReminders(byGame, [round({ status: 'FINAL' })], during)).toEqual([]);
  });
});

const fixture = (startsAt: Date | null, bye = false) => ({
  startsAt,
  opponent: null,
  isHome: null,
  bye,
  status: null,
});
const lineup = [
  { playerId: 'fit', name: 'Fit Player', slot: 'MID' },
  { playerId: 'hurt', name: 'Hurt Player', slot: 'MID' },
  { playerId: 'away', name: 'Away Player', slot: 'FWD' },
  { playerId: 'bench', name: 'Bench Player', slot: 'BENCH' },
];
const problemsAt = (stage: 'DAY_BEFORE' | 'BEFORE_GAME', now: Date) =>
  findLineupProblems({
    stage,
    lineup,
    fieldSpots: new Map([
      ['MID', 2],
      ['FWD', 2],
    ]),
    fixturesByPlayerId: new Map([
      ['fit', fixture(START)],
      ['hurt', fixture(START)],
      ['away', fixture(null, true)],
    ]),
    injuryFor: ({ playerId }) =>
      playerId === 'hurt' || playerId === 'bench'
        ? { label: 'Knee (4 weeks)', blocksSelection: true }
        : null,
    now,
  });

describe('findLineupProblems', () => {
  it('lists byes, injuries and empty spots on the field, and leaves the bench alone', () => {
    expect(problemsAt('DAY_BEFORE', before(20))).toEqual({
      unconfirmed: false,
      out: [
        { playerId: 'hurt', name: 'Hurt Player', reason: 'Knee (4 weeks)' },
        { playerId: 'away', name: 'Away Player', reason: 'bye' },
      ],
      empty: [{ slot: 'FWD', count: 1 }],
    });
  });

  it('names only players about to play once the round has begun', () => {
    expect(problemsAt('BEFORE_GAME', before(6))).toBeNull();
    expect(problemsAt('BEFORE_GAME', before(3))).toMatchObject({
      out: [{ playerId: 'hurt', gameAt: START }],
      empty: [],
    });
    expect(problemsAt('BEFORE_GAME', before(-1))).toBeNull();
  });

  it('says nothing to a coach whose lineup is ready', () => {
    expect(
      findLineupProblems({
        stage: 'LAST_CALL',
        lineup: [lineup[0]],
        fieldSpots: new Map([['MID', 1]]),
        fixturesByPlayerId: new Map(),
        injuryFor: () => null,
        now: before(1),
      })
    ).toBeNull();
  });
});

describe('lineupReminderCopy', () => {
  const copy = (problems: Parameters<typeof lineupReminderCopy>[0]['problems']) =>
    lineupReminderCopy({
      due: { round: 3, stage: 'DAY_BEFORE', at: START, wholeRound: true },
      problems,
      leagueName: 'Pub League',
      timeZone: 'Australia/Melbourne',
    });

  it('names the player, the empty spot and the lock in the league’s time zone', () => {
    expect(
      copy({
        unconfirmed: false,
        out: [{ playerId: 'hurt', name: 'Hurt Player', reason: 'Knee (4 weeks)' }],
        empty: [{ slot: 'FWD', count: 1 }],
      })
    ).toEqual({
      subject: 'Fix your Round 3 team in Pub League',
      lines: [
        'Hurt Player is out: Knee (4 weeks).',
        'Empty spots: 1 FWD.',
        'Your lineup locks at 7:30 pm AEDT on Friday.',
      ],
      push: 'Pub League: Hurt Player is out: Knee (4 weeks). Empty spots: 1 FWD. Your lineup locks at 7:30 pm AEDT on Friday.',
    });
  });

  it('tells a coach with no saved team what Statly will do', () => {
    const { subject, lines } = copy({ unconfirmed: true, out: [], empty: [] });
    expect(subject).toBe('Confirm your Round 3 team in Pub League');
    expect(lines[0]).toContain('Statly will use your last team');
  });
});
