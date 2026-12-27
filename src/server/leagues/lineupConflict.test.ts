import { describe, expect, it } from 'vitest';

import { lineupMovedOn, readLineupBase } from './lineupConflict';

const ann = { playerId: 'ann', slot: 'DEF', slotIndex: 0 };
const bea = { playerId: 'bea', slot: 'MID', slotIndex: 0 };
const all = () => true;

describe('lineupMovedOn', () => {
  it('is false for the same lineup in another order, and true for a move, an add or a removal', () => {
    expect(lineupMovedOn([ann, bea], [bea, ann], all)).toBe(false);
    expect(lineupMovedOn([ann], [{ ...ann, slotIndex: 1 }], all)).toBe(true);
    expect(lineupMovedOn([ann], [ann, bea], all)).toBe(true);
    expect(lineupMovedOn([ann, bea], [ann], all)).toBe(true);
  });

  it('ignores a player who has locked or left the squad since', () => {
    expect(lineupMovedOn([ann, bea], [ann], (playerId) => playerId !== 'bea')).toBe(false);
  });
});

describe('readLineupBase', () => {
  it('is null for an app that does not send one', () => {
    expect(readLineupBase(undefined)).toBeNull();
    expect(readLineupBase([ann, null, 'x', { playerId: 'cat' }])).toEqual([ann]);
  });
});
