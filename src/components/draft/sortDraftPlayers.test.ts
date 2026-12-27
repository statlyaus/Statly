import { describe, expect, it } from 'vitest';

import type { DraftPlayer } from '@/types/draft';

import { sortDraftPlayers, type PlayerSortKey } from './sortDraftPlayers';

function player(name: string, goals: number | null): DraftPlayer {
  return {
    id: name,
    name,
    position: 'MID',
    club: 'COL',
    stats: goals === null ? {} : { goals },
  } as unknown as DraftPlayer;
}

const players = [player('Avery', 2), player('Blake', 5), player('Casey', null), player('Drew', 1)];

describe('sortDraftPlayers by category', () => {
  it('puts the highest value first for a HIGH_WINS category', () => {
    const sorted = sortDraftPlayers(players, 'category:goals', { goals: 'HIGH_WINS' });
    expect(sorted.map((p) => p.name)).toEqual(['Blake', 'Avery', 'Drew', 'Casey']);
  });

  it('puts the lowest value first for a LOW_WINS category, with missing values last', () => {
    const sorted = sortDraftPlayers(players, 'category:goals', { goals: 'LOW_WINS' });
    expect(sorted.map((p) => p.name)).toEqual(['Drew', 'Avery', 'Blake', 'Casey']);
  });

  it('treats a category with no stored direction as HIGH_WINS', () => {
    const sorted = sortDraftPlayers(players, 'category:goals');
    expect(sorted.map((p) => p.name)).toEqual(['Blake', 'Avery', 'Drew', 'Casey']);
  });
});

describe('sortDraftPlayers by a number column', () => {
  // Each case is [sort key, player field, best-first order]. Low, Mid and High hold 1, 2 and 3.
  const highFirst = ['High', 'Mid', 'Low', 'Blank A', 'Blank B'];
  const lowFirst = ['Low', 'Mid', 'High', 'Blank A', 'Blank B'];

  function withField(name: string, field: string, value?: number | null): DraftPlayer {
    return { ...player(name, null), [field]: value } as DraftPlayer;
  }

  it.each<[PlayerSortKey, string, string[], string[]]>([
    ['statlyZ', 'statlyZScore', highFirst, lowFirst],
    ['vorp', 'vorpScore', highFirst, lowFirst],
    ['games', 'gamesPlayed', highFirst, lowFirst],
    ['tog', 'timeOnGroundPct', highFirst, lowFirst],
    ['yoy', 'yoyZDelta', highFirst, lowFirst],
    ['adpDelta', 'adpValueDelta', highFirst, lowFirst],
    ['adp', 'adp', lowFirst, highFirst],
  ])('%s sorts best first, reverses, and keeps blanks last both ways', (key, field, best, flip) => {
    const pool = [
      withField('Blank B', field, null),
      withField('Mid', field, 2),
      withField('Blank A', field),
      withField('High', field, 3),
      withField('Low', field, 1),
    ];
    const names = (reverse: boolean) =>
      sortDraftPlayers(pool, key, {}, { reverse }).map((p) => p.name);

    expect(names(false)).toEqual(best);
    expect(names(true)).toEqual(flip);
  });

  // Infinity used to lead statlyZ, vorp, games, yoy and adpDelta; it now counts as missing everywhere.
  it.each<[PlayerSortKey, string]>([
    ['statlyZ', 'statlyZScore'],
    ['vorp', 'vorpScore'],
    ['games', 'gamesPlayed'],
    ['tog', 'timeOnGroundPct'],
    ['yoy', 'yoyZDelta'],
    ['adpDelta', 'adpValueDelta'],
    ['adp', 'adp'],
  ])('%s treats a value that is not finite as missing', (key, field) => {
    const pool = [withField('Endless', field, Infinity), withField('Real', field, 1)];
    expect(sortDraftPlayers(pool, key).map((p) => p.name)).toEqual(['Real', 'Endless']);
  });

  it('breaks ties by name in both directions', () => {
    const pool = [withField('Zed', 'adp', 4), withField('Amy', 'adp', 4)];
    expect(sortDraftPlayers(pool, 'adp').map((p) => p.name)).toEqual(['Amy', 'Zed']);
    expect(sortDraftPlayers(pool, 'adp', {}, { reverse: true }).map((p) => p.name)).toEqual([
      'Amy',
      'Zed',
    ]);
  });

  it('keeps a missing category value last when reversed', () => {
    const sorted = sortDraftPlayers(
      players,
      'category:goals',
      { goals: 'LOW_WINS' },
      { reverse: true }
    );
    expect(sorted.map((p) => p.name)).toEqual(['Blake', 'Avery', 'Drew', 'Casey']);
  });
});

describe('sortDraftPlayers by text', () => {
  it.each<PlayerSortKey>(['name', 'position', 'club'])('%s sorts A to Z and reverses', (key) => {
    const pool = ['b', 'c', 'a'].map(
      (value) =>
        ({ ...player(value, null), position: value, club: value }) as unknown as DraftPlayer
    );
    expect(sortDraftPlayers(pool, key).map((p) => p.name)).toEqual(['a', 'b', 'c']);
    expect(sortDraftPlayers(pool, key, {}, { reverse: true }).map((p) => p.name)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });
});
