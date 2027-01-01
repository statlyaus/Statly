import { describe, expect, it } from 'vitest';

import {
  autoFillLineup,
  buildDefaultLineup,
  positionSuitsSlot,
  replaceUnavailable,
  scorePlayersByStats,
  type AutoFillPlayer,
} from './lineupAutoFill';

const player = (
  playerId: string,
  position: string | null,
  score = 0,
  available = true
): AutoFillPlayer => ({ playerId, position, score, available });

describe('lineupAutoFill', () => {
  it('checks positions, including dual positions', () => {
    expect(positionSuitsSlot('DEF/MID', 'MID')).toBe(true);
    expect(positionSuitsSlot('DEF/MID', 'FWD')).toBe(false);
    expect(positionSuitsSlot('Ruck', 'RUC')).toBe(true);
    expect(positionSuitsSlot('Midfielder, Forward', 'FWD')).toBe(true);
    expect(positionSuitsSlot('Defence', 'DEF')).toBe(true);
    expect(positionSuitsSlot('Utility', 'DEF')).toBe(false);
    expect(positionSuitsSlot(null, 'DEF')).toBe(false);
    expect(positionSuitsSlot(null, 'UTIL')).toBe(true);
    expect(positionSuitsSlot('FWD', 'INTERCHANGE')).toBe(true);
  });

  it('fills the scarcest position first so dual-position players go where they are needed', () => {
    const next = autoFillLineup({
      assignments: [],
      spots: [
        { slot: 'DEF', slotIndex: 0 },
        { slot: 'RUC', slotIndex: 0 },
      ],
      // The best player is the only ruck; a plain DEF-first fill would spend him on DEF.
      players: [player('def-ruc', 'DEF/RUC', 10), player('def', 'DEF', 5)],
    });
    expect(next).toEqual(
      expect.arrayContaining([
        { playerId: 'def-ruc', slot: 'RUC', slotIndex: 0 },
        { playerId: 'def', slot: 'DEF', slotIndex: 0 },
      ])
    );
  });

  it('never fills a position spot out of position, and gives UTIL and interchange the best left', () => {
    const next = autoFillLineup({
      assignments: [{ playerId: 'kept', slot: 'MID', slotIndex: 0 }],
      spots: [
        { slot: 'MID', slotIndex: 0 },
        { slot: 'RUC', slotIndex: 0 },
        { slot: 'UTIL', slotIndex: 0 },
        { slot: 'INTERCHANGE', slotIndex: 0 },
      ],
      players: [
        player('kept', 'MID', 1),
        player('fwd-best', 'FWD', 9),
        player('fwd-next', 'FWD', 4),
        player('hurt', 'RUC', 20, false),
      ],
    });
    expect(next).toEqual([
      { playerId: 'kept', slot: 'MID', slotIndex: 0 },
      { playerId: 'fwd-best', slot: 'UTIL', slotIndex: 0 },
      { playerId: 'fwd-next', slot: 'INTERCHANGE', slotIndex: 0 },
    ]);
  });

  it('replaces players who are out, from the bench and then the interchange', () => {
    const next = replaceUnavailable({
      assignments: [
        { playerId: 'def-out', slot: 'DEF', slotIndex: 0 },
        { playerId: 'def-fit', slot: 'DEF', slotIndex: 1 },
        { playerId: 'ruc-out', slot: 'RUC', slotIndex: 0 },
        { playerId: 'mid-out', slot: 'MID', slotIndex: 0 },
        { playerId: 'fwd-locked', slot: 'FWD', slotIndex: 0 },
        { playerId: 'mid-locked', slot: 'INTERCHANGE', slotIndex: 0 },
        { playerId: 'ruc-cover', slot: 'INTERCHANGE', slotIndex: 1 },
      ],
      players: [
        player('def-out', 'DEF', 9, false),
        player('def-fit', 'DEF', 1),
        player('ruc-out', 'RUC', 9, false),
        player('mid-out', 'MID', 9, false),
        player('fwd-locked', 'FWD', 9, false),
        player('mid-locked', 'MID', 9),
        player('ruc-cover', 'RUC', 1),
        player('bench-best', 'DEF', 8),
        player('bench-next', 'DEF/FWD', 5),
      ],
      isLocked: (playerId) => playerId.endsWith('-locked'),
    });
    expect(
      Object.fromEntries(next.map((row) => [`${row.slot} ${row.slotIndex}`, row.playerId]))
    ).toEqual({
      'DEF 0': 'bench-best',
      'DEF 1': 'def-fit',
      'RUC 0': 'ruc-cover',
      // Nobody fit and unlocked can play here, so he stays.
      'MID 0': 'mid-out',
      'FWD 0': 'fwd-locked',
      'INTERCHANGE 0': 'mid-locked',
      'INTERCHANGE 1': 'bench-next',
    });
  });

  it('keeps valid previous picks and marks where the default came from', () => {
    const spots = [
      { slot: 'DEF' as const, slotIndex: 0 },
      { slot: 'MID' as const, slotIndex: 0 },
    ];
    const players = [player('d', 'DEF', 1), player('m', 'MID', 1), player('m2', 'MID', 5)];
    const carried = buildDefaultLineup({
      spots,
      players,
      previous: [
        { playerId: 'm', slot: 'MID', slotIndex: 0 },
        { playerId: 'd', slot: 'MID', slotIndex: 1 },
      ],
    });
    expect(carried.source).toBe('CARRIED');
    expect(carried.assignments).toEqual([
      { playerId: 'm', slot: 'MID', slotIndex: 0 },
      { playerId: 'd', slot: 'DEF', slotIndex: 0 },
    ]);

    const fresh = buildDefaultLineup({ spots, players });
    expect(fresh.source).toBe('AUTO');
    expect(fresh.assignments).toEqual(
      expect.arrayContaining([
        { playerId: 'd', slot: 'DEF', slotIndex: 0 },
        { playerId: 'm2', slot: 'MID', slotIndex: 0 },
      ])
    );
  });

  it('scores players across categories, discounting few games and low-wins categories', () => {
    const scores = scorePlayersByStats(
      [{ key: 'goals' }, { key: 'turnovers', direction: 'LOW_WINS' }],
      {
        a: { gamesPlayed: 10, values: { goals: 3, turnovers: 2 } },
        b: { gamesPlayed: 10, values: { goals: 1, turnovers: 4 } },
        c: { gamesPlayed: 1, values: { goals: 3, turnovers: 2 } },
      }
    );
    expect(scores.get('a')!).toBeGreaterThan(scores.get('b')!);
    expect(scores.get('a')!).toBeGreaterThan(scores.get('c')!);
  });
});
