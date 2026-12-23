import { beforeEach, describe, expect, it, vi } from 'vitest';

const randomInt = vi.hoisted(() => vi.fn());
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return { ...actual, default: { ...actual, randomInt }, randomInt };
});

import { placeNewDrafters, shuffleDrafters } from '@/server/draft/domain/draftOrderPlacement';

beforeEach(() => randomInt.mockReset());

describe('shuffleDrafters', () => {
  it('draws each place evenly from the teams left and keeps every team once', () => {
    randomInt.mockReturnValue(0);
    const teams = ['a', 'b', 'c', 'd'];

    expect(shuffleDrafters(teams)).toEqual(['b', 'c', 'd', 'a']);
    expect(randomInt.mock.calls).toEqual([[4], [3], [2]]);
    expect(teams).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('placeNewDrafters', () => {
  it('puts each new team in any place of a random order, including first and last', () => {
    randomInt.mockReturnValueOnce(0).mockReturnValueOnce(3);

    expect(placeNewDrafters(['a', 'b'], ['new-1', 'new-2'], 'RANDOM')).toEqual([
      'new-1',
      'a',
      'b',
      'new-2',
    ]);
    // Two teams have three places for the first arrival, then four for the second.
    expect(randomInt.mock.calls).toEqual([[3], [4]]);
  });

  it('puts new teams last in a manual order', () => {
    expect(placeNewDrafters(['a', 'b'], ['new-1', 'new-2'], 'MANUAL')).toEqual([
      'a',
      'b',
      'new-1',
      'new-2',
    ]);
    expect(randomInt).not.toHaveBeenCalled();
  });
});
