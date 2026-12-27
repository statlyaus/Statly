import { ApiError } from '~/api/client';

import { lineupAnswer } from './teamFixtures';
import {
  candidatesFor,
  defaultLine,
  fillEmptySpots,
  lockLine,
  playerLockedAt,
  playersById,
  removeFromSpot,
  saveRefusal,
  settleDraft,
  spotsFor,
} from './teamModel';

const NOW = new Date('2030-01-10T09:00:00Z');
const STARTED = '2030-01-10T08:30:00Z';
const TZ = 'Australia/Melbourne';
const defence1 = { id: 'DEF-0', slot: 'DEF', slotIndex: 0 } as const;
const ruck = { id: 'RUC-0', slot: 'RUC', slotIndex: 0 } as const;

const withGame = (playerId: string, gameStartsAt: string) => {
  const data = lineupAnswer();
  return {
    ...data,
    rosterPlayers: data.rosterPlayers.map((player) =>
      player.playerId === playerId ? { ...player, gameStartsAt } : player
    ),
  };
};

it('locks a player when their own game starts, and only under that rule', () => {
  const data = withGame('ann', STARTED);
  expect(playerLockedAt(data, 'ann', NOW)).toBe(STARTED);
  expect(playerLockedAt(data, 'ann', new Date('2030-01-10T08:00:00Z'))).toBeNull();
  expect(playerLockedAt({ ...data, lockPolicy: 'THURSDAY_7PM_AEST' }, 'ann', NOW)).toBeNull();
});

it('puts a player who has locked back where they were saved', () => {
  const draft = [
    { playerId: 'dee', slot: 'DEF', slotIndex: 0 },
    { playerId: 'bea', slot: 'DEF', slotIndex: 1 },
  ] as const;
  const answer = withGame('ann', STARTED);
  const settled = settleDraft({ players: draft, base: answer.players }, answer, NOW);
  expect(settled).toContainEqual({ playerId: 'ann', slot: 'DEF', slotIndex: 0 });
  expect(settled.map((entry) => entry.playerId)).not.toContain('dee');
});

it('drops a player who has left the squad from the draft', () => {
  const data = lineupAnswer();
  const left = { ...data, rosterPlayers: data.rosterPlayers.filter((p) => p.playerId !== 'bea') };
  expect(
    settleDraft({ players: data.players, base: data.players }, left, NOW).map(
      (entry) => entry.playerId
    )
  ).toEqual(['ann', 'rae']);
});

it('keeps the spot of a player who was locked in before leaving the squad', () => {
  const data = lineupAnswer();
  const [bea] = data.rosterPlayers.filter((p) => p.playerId === 'bea');
  const traded = {
    ...data,
    players: data.players.map((p) => (p.playerId === 'bea' ? { ...p, lockedAt: STARTED } : p)),
    rosterPlayers: data.rosterPlayers.filter((p) => p !== bea),
    departedPlayers: [bea!],
  };
  const settled = settleDraft(
    { players: [{ playerId: 'dee', slot: 'DEF', slotIndex: 1 }], base: traded.players },
    traded,
    NOW
  );
  expect(settled).toEqual([{ playerId: 'bea', slot: 'DEF', slotIndex: 1 }]);
  expect(playersById(traded).get('bea')).toBe(bea);
});

it('offers only players who suit the spot, can move and would change something', () => {
  const data = lineupAnswer();
  const ids = (spot: typeof defence1 | typeof ruck, answer = data) =>
    candidatesFor(spot, answer.players, answer, NOW).map(({ player }) => player.playerId);
  expect(ids(defence1)).toEqual(['dee']);
  expect(ids(ruck)).toEqual([]);
  expect(ids(defence1, withGame('dee', STARTED))).toEqual([]);
});

it('offers a bench player the empty spot first, and never a locked one', () => {
  const data = withGame('ann', STARTED);
  const dee = data.rosterPlayers[3];
  const withoutBea = removeFromSpot(data.players, { slot: 'DEF', slotIndex: 1 });
  expect(spotsFor(dee, withoutBea, data, NOW).map((spot) => spot.slotIndex)).toEqual([1]);
  const open = lineupAnswer();
  expect(spotsFor(dee, withoutBea, open, NOW).map((spot) => spot.slotIndex)).toEqual([1, 0]);
});

it('fills an empty spot but leaves out a player who cannot play', () => {
  const data = lineupAnswer();
  const gap = removeFromSpot(data.players, { slot: 'DEF', slotIndex: 0 });
  expect(fillEmptySpots(gap, data, NOW)).toHaveLength(3);
  const onBye = {
    ...data,
    rosterPlayers: data.rosterPlayers.map((player) => ({
      ...player,
      bye: ['ann', 'dee'].includes(player.playerId),
    })),
  };
  expect(fillEmptySpots(gap, onBye, NOW)).toHaveLength(2);
});

it('says when the round locks', () => {
  const at = (context: Partial<NonNullable<ReturnType<typeof lineupAnswer>['context']>>) =>
    lockLine(
      lineupAnswer({ context: { startsAt: null, lockAt: null, lockState: 'OPEN', ...context } }),
      TZ,
      NOW
    );
  expect(at({}).message).toBe('Each player locks when their own game starts.');
  expect(at({ lockAt: '2030-01-17T08:00:00Z' })).toEqual({
    tone: 'deadline',
    message: expect.stringMatching(/^Round 5 locks Thu.*7:00 pm/),
  });
  expect(at({ lockState: 'LOCKED' }).message).toBe('Round 5 is locked.');
  expect(at({ lockState: 'TIMING_UNAVAILABLE' }).tone).toBe('outage');
});

it('says where an unsaved lineup came from', () => {
  expect(defaultLine(lineupAnswer())).toBeNull();
  expect(
    defaultLine(lineupAnswer({ savedRound: null, defaultSource: 'CARRIED', carriedFromRound: 4 }))
  ).toMatch(/Round 4 lineup/);
});

it('names the players in a refusal', () => {
  const error = new ApiError('Invalid lineup', 400, undefined, [
    'Player ann is locked.',
    'Player rae is listed as RUC and can’t play DEF.',
  ]);
  expect(saveRefusal(error, lineupAnswer().rosterPlayers)).toBe(
    'Ann Able is locked. Rae Tall is listed as RUC and can’t play DEF.'
  );
});
