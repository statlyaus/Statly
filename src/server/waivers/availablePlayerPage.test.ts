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

  it('sorts by a league category best-first, honouring LOW_WINS and keeping missing stats last on reverse', () => {
    const pool = [
      {
        ...player('a', 'High Tackler', 'SYD', 'MID', 2),
        stats: { tackles: 7.5, turnovers: 4.8 },
        statlyZBreakdown: [
          { category: 'tackles' as const, value: 7.5, zScore: 1.9 },
          { category: 'turnovers' as const, value: 4.8, zScore: -1.4 },
        ],
      },
      {
        ...player('b', 'Clean User', 'COL', 'DEF', 3),
        stats: { tackles: 3.1, turnovers: 1.2 },
        statlyZBreakdown: [
          { category: 'tackles' as const, value: 3.1, zScore: -0.6 },
          { category: 'turnovers' as const, value: 1.2, zScore: 1.8 },
        ],
      },
      {
        ...player('c', 'Unplayed Rookie', 'ESS', 'FWD', 0),
        statlyZScore: undefined,
        stats: {},
        statlyZBreakdown: [],
      },
    ];

    expect(ids(pageAvailablePlayers(pool, { limit: 5, sort: 'category:tackles' }))).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(
      ids(pageAvailablePlayers(pool, { limit: 5, sort: 'category:tackles', sortDir: 'asc' }))
    ).toEqual(['b', 'a', 'c']);
    // Turnovers is LOW_WINS (zScore already negated on server; also test raw-stat fallback via categoryDirections).
    expect(ids(pageAvailablePlayers(pool, { limit: 5, sort: 'category:turnovers' }))).toEqual([
      'b',
      'a',
      'c',
    ]);

    const rawOnlyPool = pool.map(({ statlyZBreakdown: _omit, ...rest }) => rest);
    expect(
      ids(
        pageAvailablePlayers(rawOnlyPool, {
          limit: 5,
          sort: 'category:turnovers',
          categoryDirections: { turnovers: 'LOW_WINS' },
        })
      )
    ).toEqual(['b', 'a', 'c']);
  });

  it('sorts by games played, rostered percentage, and category-need Fit Z across focused categories', () => {
    const pool = [
      {
        ...player('ruck-specialist', 'Ruck Specialist', 'MEL', 'RUC', 1.2),
        gamesPlayed: 14,
        rosteredPct: 18,
        statlyZBreakdown: [
          { category: 'goals' as const, value: 0.3, zScore: -0.9 },
          { category: 'hitouts' as const, value: 34.0, zScore: 2.6 },
          { category: 'tackles' as const, value: 4.9, zScore: 0.8 },
        ],
      },
      {
        ...player('goal-sneak', 'Goal Sneak', 'GEE', 'FWD', 3.5),
        gamesPlayed: 6,
        rosteredPct: 64,
        statlyZBreakdown: [
          { category: 'goals' as const, value: 2.8, zScore: 2.9 },
          { category: 'hitouts' as const, value: 0, zScore: -0.5 },
          { category: 'tackles' as const, value: 2.4, zScore: -0.7 },
        ],
      },
      {
        ...player('debutant', 'Late Debutant', 'RIC', 'MID', 0),
        statlyZScore: undefined,
        gamesPlayed: 0,
        rosteredPct: 2,
        statlyZBreakdown: [],
      },
    ];

    expect(ids(pageAvailablePlayers(pool, { limit: 5, sort: 'games' }))).toEqual([
      'ruck-specialist',
      'goal-sneak',
      'debutant',
    ]);
    expect(ids(pageAvailablePlayers(pool, { limit: 5, sort: 'rosteredPct' }))).toEqual([
      'goal-sneak',
      'ruck-specialist',
      'debutant',
    ]);
    // Overall goal-sneak (3.5) beats ruck-specialist (1.2), but focusing hitouts + tackles flips to ruck-specialist (+3.4 vs -1.2).
    expect(
      ids(
        pageAvailablePlayers(pool, {
          limit: 5,
          sort: 'needFit',
          focusCategories: ['hitouts', 'tackles'],
        })
      )
    ).toEqual(['ruck-specialist', 'goal-sneak', 'debutant']);
  });

  it('filters by instant free-agent vs waiver status, dual-position (DPP), and minimum games', () => {
    const pool = [
      {
        ...player('fa-dpp', 'Instant Dual', 'COL', 'DEF/MID', 4),
        waiverOnly: false,
        gamesPlayed: 12,
      },
      {
        ...player('waiver-dpp', 'Held Dual', 'SYD', 'MID/FWD', 6),
        waiverOnly: true,
        gamesPlayed: 4,
      },
      {
        ...player('fa-single', 'Instant Single', 'CAR', 'RUC', 5),
        waiverOnly: false,
        gamesPlayed: 2,
      },
    ];

    expect(ids(pageAvailablePlayers(pool, { limit: 5, availability: 'FREE_AGENT' }))).toEqual([
      'fa-single',
      'fa-dpp',
    ]);
    expect(ids(pageAvailablePlayers(pool, { limit: 5, availability: 'WAIVERS' }))).toEqual([
      'waiver-dpp',
    ]);
    expect(ids(pageAvailablePlayers(pool, { limit: 5, position: 'DPP' }))).toEqual([
      'waiver-dpp',
      'fa-dpp',
    ]);
    expect(ids(pageAvailablePlayers(pool, { limit: 5, minGames: 5 }))).toEqual(['fa-dpp']);
    expect(
      ids(
        pageAvailablePlayers(pool, {
          limit: 5,
          availability: 'FREE_AGENT',
          position: 'DPP',
          minGames: 3,
        })
      )
    ).toEqual(['fa-dpp']);
  });
});
