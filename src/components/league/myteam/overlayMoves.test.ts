import { describe, expect, it } from 'vitest';

import { overlayMoves } from './myTeamLineup';

type LineupAssignment = Parameters<typeof overlayMoves>[0]['base'][number];

const at = (playerId: string, slotIndex: number): LineupAssignment => ({
  playerId,
  slot: 'DEF',
  slotIndex,
});
const lay = (
  base: LineupAssignment[],
  moves: LineupAssignment[],
  saved: LineupAssignment[],
  locked: string[] = []
) =>
  overlayMoves({
    base,
    moves,
    saved,
    inSquad: (playerId) => playerId !== 'gone',
    isLocked: (playerId) => locked.includes(playerId),
  }).sort((left, right) => left.slotIndex - right.slotIndex);

describe('overlayMoves', () => {
  it('keeps the spots the coach did not change as the other device saved them', () => {
    expect(lay([at('ann', 0)], [at('ann', 0), at('bea', 1)], [at('cat', 0)])).toEqual([
      at('cat', 0),
      at('bea', 1),
    ]);
  });

  it('puts a moved player in one spot only, and empties one the coach emptied', () => {
    expect(lay([at('ann', 0)], [at('ann', 1)], [at('ann', 2)])).toEqual([at('ann', 1)]);
    expect(lay([at('ann', 0)], [], [at('ann', 0), at('bea', 1)])).toEqual([at('bea', 1)]);
    expect(lay([at('ann', 0)], [], [at('cat', 0)])).toEqual([at('cat', 0)]);
  });

  it('keeps a swap, a lock, and drops a player who has left', () => {
    const pair = [at('ann', 0), at('bea', 1)];
    const swapped = [at('bea', 0), at('ann', 1)];
    expect(lay(pair, swapped, pair)).toEqual(swapped);
    expect(lay(pair, [at('cat', 0), at('bea', 1)], pair, ['ann'])).toEqual(pair);
    expect(lay(pair, [...pair, at('gone', 2)], pair)).toEqual(pair);
  });
});
