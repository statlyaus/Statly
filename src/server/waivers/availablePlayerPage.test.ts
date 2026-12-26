import { describe, expect, it } from 'vitest';

import { pageAvailablePlayers } from './availablePlayerPage';

const player = (
  id: string,
  name: string,
  club: string,
  position: string,
  statlyZScore: number
) => ({
  id,
  name,
  club,
  position,
  statlyZScore,
});

// In id order, as the database returns them: the best player is last.
const players = [
  player('p1', 'Nick Daicos', 'Collingwood', 'MID', 4),
  player('p2', 'Josh Daicos', 'Collingwood', 'DEF/MID', 2),
  player('p3', 'Max Gawn', 'Melbourne', 'RUC', 6),
  player('p4', 'Tim English', 'Western Bulldogs', 'RUC', 1),
  player('p5', 'Zach Merrett', 'Essendon', 'MID', 9),
];
const ids = (result: { page: Array<{ id: string }> }) => result.page.map(({ id }) => id);

describe('waiver available-player page', () => {
  it('puts the best players of the whole pool on the first page, not the first ids', () => {
    expect(ids(pageAvailablePlayers(players, { limit: 2 }))).toEqual(['p5', 'p3']);
  });

  it('pages through every player once, in rank order', () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const result = pageAvailablePlayers(players, { limit: 2, cursor });
      seen.push(...ids(result));
      cursor = result.nextCursor ?? undefined;
    } while (cursor);

    expect(seen).toEqual(['p5', 'p3', 'p1', 'p2', 'p4']);
  });

  it('skips nobody when the last player shown is rostered before the next page is asked for', () => {
    const { nextCursor } = pageAvailablePlayers(players, { limit: 2 });
    const withoutGawn = players.filter(({ id }) => id !== 'p3');

    expect(ids(pageAvailablePlayers(withoutGawn, { limit: 2, cursor: nextCursor! }))).toEqual([
      'p1',
      'p2',
    ]);
  });

  it('starts again for a page left open since before pages were ranked, so it misses nobody', () => {
    expect(ids(pageAvailablePlayers(players, { limit: 5, cursor: 'p1' }))).toHaveLength(5);
  });

  it('puts players with no stats after everyone with stats, however low they rank', () => {
    const pool = [
      { ...player('n1', 'Aaron Newlisted', 'Carlton', 'MID', 0), statlyZScore: null },
      player('p6', 'Below Average', 'Carlton', 'MID', -3),
      ...players,
      { ...player('n2', 'Adam Newlisted', 'Carlton', 'MID', 0), statlyZScore: undefined },
    ];

    expect(ids(pageAvailablePlayers(pool, { limit: 10 }))).toEqual([
      'p5',
      'p3',
      'p1',
      'p2',
      'p4',
      'p6',
      'n1',
      'n2',
    ]);
  });

  it('sorts the whole pool by name, position or club before paging', () => {
    const first = (sort: string) => ids(pageAvailablePlayers(players, { limit: 1, sort }))[0];

    expect(first('name')).toBe('p2');
    expect(first('position')).toBe('p2');
    expect(first('club')).toBe('p2');
    expect(first('nonsense')).toBe('p5');
  });

  it('filters the whole pool by position, counting dual-position players in both', () => {
    const mids = pageAvailablePlayers(players, { limit: 1, position: 'MID' });

    expect(ids(mids)).toEqual(['p5']);
    expect(mids.total).toBe(3);
    expect(ids(pageAvailablePlayers(players, { limit: 5, position: 'DEF' }))).toEqual(['p2']);
  });

  it('searches every available player by name, club or position', () => {
    const search = (term: string) => ids(pageAvailablePlayers(players, { limit: 5, search: term }));

    expect(search('daicos')).toEqual(['p1', 'p2']);
    expect(search(' GAWN ')).toEqual(['p3']);
    expect(search('essendon')).toEqual(['p5']);
    expect(search('ruc')).toEqual(['p3', 'p4']);
  });

  it('reports how many match, how many are free, and every position in the pool', () => {
    expect(pageAvailablePlayers(players, { limit: 1, search: 'daicos' })).toMatchObject({
      total: 2,
      poolSize: 5,
      positions: ['DEF', 'MID', 'RUC'],
    });
  });

  it('puts a deep-linked player first on the first page when he is beyond it', () => {
    const result = pageAvailablePlayers(players, { limit: 2, requestedPlayerId: 'p4' });

    expect(ids(result)).toEqual(['p4', 'p5', 'p3']);
  });

  it('ignores a deep-linked player who is already on the page, unavailable, or on a later page request', () => {
    expect(ids(pageAvailablePlayers(players, { limit: 2, requestedPlayerId: 'p3' }))).toHaveLength(
      2
    );
    expect(
      ids(pageAvailablePlayers(players, { limit: 2, requestedPlayerId: 'rostered' }))
    ).toHaveLength(2);
    const { nextCursor } = pageAvailablePlayers(players, { limit: 2 });
    expect(
      ids(pageAvailablePlayers(players, { limit: 2, cursor: nextCursor!, requestedPlayerId: 'p4' }))
    ).toEqual(['p1', 'p2']);
  });
});
