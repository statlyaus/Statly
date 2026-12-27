import { ApiError } from '~/api/client';

import {
  applyDraftEvent,
  clockMilestone,
  clockPhase,
  clockText,
  overnightLine,
  spokenClock,
  moveInQueue,
  neededLine,
  nextPickFor,
  pickFailure,
  picksByRound,
  rosterGroups,
  secondsLeft,
  teamForPick,
  visiblePlayers,
  waitLine,
  type DraftBoard,
  type DraftRoom,
} from './draftModel';
import type { DraftBoardPick, DraftEvent, DraftPlayersAnswer } from './draftTypes';

jest.mock('~/lib/firebase', () => ({ auth: null }));

const NOW = Date.parse('2026-03-01T09:00:00.000Z');
const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();

const board: DraftBoard = {
  sequence: 4,
  status: 'LIVE',
  currentPick: 1,
  clock: {
    status: 'LIVE',
    revision: 2,
    durationSeconds: 60,
    serverNow: at(0),
    startedAt: at(0),
    deadlineAt: at(60),
  },
  clockOffset: 0,
  picks: [],
};
const player = { id: 'p1', name: 'Pat Cripps', position: 'MID', club: 'CARL' };
const pick = (overall: number, extra: Partial<DraftBoardPick> = {}): DraftBoardPick => ({
  id: `pick-${overall}`,
  overall,
  round: Math.ceil(overall / 4),
  slot: 1,
  auto: false,
  player: { ...player, id: `p${overall}` },
  member: { id: 'm1', displayName: 'One' },
  ...extra,
});
const pickEvent = (sequence: number, overall: number): DraftEvent => ({
  draftId: 'd1',
  sequence,
  event: 'draft:pick-made',
  data: {
    event: {
      ...pick(overall),
      currentPick: overall + 1,
      status: 'LIVE',
      pickStartedAt: at(10),
      pickDeadlineAt: at(70),
      schedulingVersion: 3,
      durationSeconds: 60,
      serverNow: at(10),
    },
  },
});
const room = {
  draftType: 'SNAKE',
  totalPicks: 12,
  teams: ['m1', 'm2', 'm3', 'm4'].map((memberId, index) => ({
    slot: index + 1,
    memberId,
    userId: `u${index + 1}`,
    name: memberId,
  })),
  pickOwnerships: [],
} as unknown as DraftRoom;

describe('applyDraftEvent', () => {
  it('adds the next pick and starts the next clock', () => {
    const next = applyDraftEvent(board, pickEvent(5, 1), NOW + 10_000);
    expect(next).toMatchObject({ sequence: 5, currentPick: 2, picks: [{ overall: 1 }] });
    expect(next?.clock).toMatchObject({ status: 'LIVE', deadlineAt: at(70), revision: 3 });
  });

  it('ignores a repeat and asks for a reload after a gap', () => {
    expect(applyDraftEvent(board, pickEvent(4, 1), NOW)).toBe(board);
    expect(applyDraftEvent(board, pickEvent(6, 2), NOW)).toBeNull();
  });

  it('holds the clock on a pause and reloads for the end of the draft', () => {
    const paused = applyDraftEvent(
      board,
      {
        draftId: 'd1',
        sequence: 5,
        event: 'draft:paused',
        data: {
          event: {
            status: 'PAUSED',
            schedulingVersion: 3,
            durationSeconds: 60,
            serverNow: at(20),
            pickStartedAt: null,
            pickDeadlineAt: null,
            pausedRemainingSeconds: 40,
          },
        },
      },
      NOW + 20_000
    )!;
    expect(paused.status).toBe('PAUSED');
    expect(secondsLeft(paused.clock, paused.clockOffset, NOW + 500_000)).toBe(40);
    const over = { draftId: 'd1', sequence: 5, event: 'draft:completed', data: {} } as const;
    expect(applyDraftEvent(board, over, NOW)).toBeNull();
  });

  it('reloads when a draft starts with picks already filled by kept players', () => {
    const start = (keeperPicksCount?: number): DraftEvent => ({
      draftId: 'd1',
      sequence: 5,
      event: 'draft:started',
      data: {
        event: {
          status: 'LIVE',
          schedulingVersion: 3,
          durationSeconds: 60,
          serverNow: at(0),
          pickStartedAt: at(0),
          pickDeadlineAt: at(60),
          pausedRemainingSeconds: null,
          keeperPicksCount,
        },
      },
    });
    expect(applyDraftEvent(board, start(), NOW)).toMatchObject({ sequence: 5, status: 'LIVE' });
    expect(applyDraftEvent(board, start(4), NOW)).toBeNull();
  });

  it('does not let a late event take time off the clock offset already known', () => {
    expect(applyDraftEvent(board, pickEvent(5, 1), NOW + 18_000)?.clockOffset).toBe(0);
  });
});

it('counts down on the server’s time when the phone’s clock is wrong', () => {
  const left = (offset: number, now: number) => secondsLeft(board.clock, offset, now);
  expect(left(120_000, NOW + 120_000)).toBe(60);
  expect(left(-90_000, NOW - 90_000 + 45_000)).toBe(15);
  expect(clockPhase(board.clock, left(0, NOW + 61_000))).toBe('finalising');
  expect(clockPhase(board.clock, left(0, NOW + 76_000))).toBe('overdue');
});

it('reads a slow draft’s clock in hours', () => {
  expect(clockText(12 * 3_600 + 5 * 60 + 9)).toBe('12h 5m');
  expect(clockText(3_599)).toBe('59:59');
  expect(spokenClock(12 * 3_600 + 60)).toBe('12 hours 1 minute');
  expect(spokenClock(3_600)).toBe('1 hour');
});

it('says when the clock starts again overnight', () => {
  const slow = {
    ...room,
    timeZone: 'Australia/Melbourne',
    overnightPause: { startHour: 22, endHour: 7 },
  };
  expect(overnightLine(slow, Date.parse('2030-01-10T12:30:00Z'))).toBe(
    'Overnight pause. The pick clock starts again at 7:00 am'
  );
  expect(overnightLine(slow, Date.parse('2030-01-10T02:00:00Z'))).toBeNull();
  expect(overnightLine(room, Date.parse('2030-01-10T12:30:00Z'))).toBeNull();
});

it('says each milestone once, even when ticks are missed', () => {
  expect(clockMilestone(31, 30)).toBe('30 seconds left.');
  expect(clockMilestone(30, 29)).toBeNull();
  expect(clockMilestone(32, 8)).toBe('10 seconds left.');
  expect(clockMilestone(1, 0)).toBe('Time is up.');
});

it('works out turns through a snake order', () => {
  expect([4, 5, 8, 9].map((overall) => teamForPick(room, overall)?.memberId)).toEqual([
    'm4',
    'm4',
    'm1',
    'm1',
  ]);
  expect(nextPickFor(room, room.teams[0]!, { currentPick: 2, picks: [] })).toBe(8);
  expect(nextPickFor(room, room.teams[0]!, { currentPick: 10, picks: [] })).toBeNull();
  expect(waitLine(2, 8)).toBe('6 picks until yours, at pick 8');
  expect(waitLine(7, 8)).toBe('You are next, at pick 8');
});

it('gives a traded pick to its new team and skips picks filled with kept players', () => {
  const traded = {
    ...room,
    pickOwnerships: [
      { round: 1, originalSlot: 2, ownerMemberId: 'm1' },
      { round: 2, originalSlot: 1, ownerMemberId: 'm2' },
    ],
  };
  expect([1, 2, 7, 8].map((overall) => teamForPick(traded, overall)?.memberId)).toEqual([
    'm1',
    'm1',
    'm2',
    'm2',
  ]);
  const kept = [{ overall: 2 }] as DraftBoardPick[];
  expect(nextPickFor(traded, room.teams[0]!, { currentPick: 2, picks: [] })).toBe(2);
  expect(nextPickFor(traded, room.teams[0]!, { currentPick: 1, picks: kept })).toBe(1);
  expect(nextPickFor(traded, room.teams[0]!, { currentPick: 2, picks: kept })).toBe(9);
});

it('sorts by rating, puts unrated players last and leaves out drafted ones', () => {
  const pool = {
    players: [
      { ...player, id: 'a', name: 'Ann', statlyZScore: 0, gamesPlayed: 0 },
      { ...player, id: 'b', name: 'Bo', statlyZScore: -2, gamesPlayed: 9, stats: { clangers: 2 } },
      { ...player, id: 'c', name: 'Cy', statlyZScore: 3, gamesPlayed: 9, stats: { clangers: 5 } },
      { ...player, id: 'd', name: 'Di', position: 'RUC', statlyZScore: 1, gamesPlayed: 9 },
    ],
    selectedCategories: ['clangers'],
    categoryDirections: { clangers: 'LOW_WINS' },
  } as unknown as DraftPlayersAnswer;
  const ids = (view: Partial<Parameters<typeof visiblePlayers>[1]>) =>
    visiblePlayers(pool, {
      taken: new Set(),
      search: '',
      position: null,
      sort: 'rating',
      ...view,
    }).map((entry) => entry.id);
  expect(ids({})).toEqual(['c', 'd', 'b', 'a']);
  expect(ids({ taken: new Set(['c']), position: 'MID' })).toEqual(['b', 'a']);
  expect(ids({ sort: 'clangers' as never })).toEqual(['b', 'c', 'a', 'd']);
  expect(ids({ search: ' di ' })).toEqual(['d']);
});

it('fills positions before the bench and says what is still needed', () => {
  const mids = ['a', 'b'].map((id) => ({ ...player, id }));
  const groups = rosterGroups(mids, { DEF: 1, MID: 1, RUC: 0, FWD: 2, BENCH: 2 });
  const names = Object.fromEntries(groups.map((g) => [g.position, g.players.map((p) => p.id)]));
  expect(names).toMatchObject({ MID: ['a'], BENCH: ['b'], DEF: [] });
  expect(neededLine(groups)).toBe('Still to fill: 1 DEF, 2 FWD, 1 bench');
});

it('groups picks by round, newest or oldest first', () => {
  const picks = [pick(1), pick(4), pick(5)];
  const shape = (newest: boolean) =>
    picksByRound(picks, newest).map((round) => [round.title, round.data.map((p) => p.overall)]);
  expect(shape(true)).toEqual([
    ['Round 2', [5]],
    ['Round 1', [4, 1]],
  ]);
  expect(shape(false)).toEqual([
    ['Round 1', [1, 4]],
    ['Round 2', [5]],
  ]);
});

it('moves a queued player one place and stops at the ends', () => {
  expect(moveInQueue(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
  expect(moveInQueue(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
});

it('repeats the server’s refusal but claims nothing about an unanswered pick', () => {
  expect(pickFailure('Pat', new ApiError('Player already picked', 400))).toBe(
    'Pat was not drafted. Player already picked.'
  );
  expect(pickFailure('Pat', new Error('boom'))).toMatch(/^Statly did not confirm Pat\./);
});
