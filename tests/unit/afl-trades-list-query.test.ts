import { describe, expect, it } from 'vitest';

import {
  biggestWins,
  clubSlug,
  filterTrades,
  parseTradesListQuery,
  tradesListClubs,
  tradesListUnrecognised,
  tradesListHref,
  combineLadders,
  tradeLadder,
  tradeLadderByYear,
  tradesListYears,
  tradeYearSummaries,
} from '@/components/aflTradeStory/tradesListQuery';
import { clubChainsHref } from '@/components/aflTradeStory/tradePageModel';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/** The public trade list's filters: year and club combine, and the address says what is shown. */

const trade = (
  tradeId: string,
  year: number,
  clubs: [string, number][],
  provisional = false,
  projected = false
): AflTradeStorySampleSummary => ({
  tradeId,
  year,
  clubNames: clubs.map(([name]) => name),
  clubIds: clubs.map(([name]) => `club:${clubSlug(name)}`),
  results: clubs.map(([clubName, net]) => ({
    clubId: `club:${clubSlug(clubName)}`,
    clubName,
    net,
    provisional,
    projected,
    received: [`asset for ${clubName}`],
    receivedValues: [net],
    line: [{ season: null, net }],
  })),
});

const stories = [
  trade('t1', 2025, [
    ['Geelong', 10],
    ['GWS', -10],
  ]),
  trade('t2', 2025, [
    ['Carlton', -80],
    ['Western Bulldogs', 80],
  ]),
  trade('t3', 2024, [
    ['Geelong', 40],
    ['Carlton', -40],
  ]),
  trade(
    't4',
    2024,
    [
      ['GWS', 200],
      ['Sydney', -200],
    ],
    true
  ),
];

describe('trade list query', () => {
  it('names clubs as address words and lists years newest first', () => {
    expect(clubSlug('Western Bulldogs')).toBe('western-bulldogs');
    expect(clubSlug('GWS')).toBe('gws');
    expect(tradesListYears(stories)).toEqual([2025, 2024]);
    expect(tradesListClubs(stories).map(({ slug }) => slug)).toEqual([
      'carlton',
      'geelong',
      'gws',
      'sydney',
      'western-bulldogs',
    ]);
  });

  it('gives each of the 18 clubs its own address word, the same every time', () => {
    // The display names of every club in the approved bundle (trade-story-bundle:f9d841e0…), with
    // Footscray already shown as Western Bulldogs.
    const expected: Record<string, string> = {
      Adelaide: 'adelaide',
      'Brisbane Lions': 'brisbane-lions',
      Carlton: 'carlton',
      Collingwood: 'collingwood',
      Essendon: 'essendon',
      Fremantle: 'fremantle',
      Geelong: 'geelong',
      'Gold Coast': 'gold-coast',
      GWS: 'gws',
      Hawthorn: 'hawthorn',
      Melbourne: 'melbourne',
      'North Melbourne': 'north-melbourne',
      'Port Adelaide': 'port-adelaide',
      Richmond: 'richmond',
      'St Kilda': 'st-kilda',
      Sydney: 'sydney',
      'West Coast': 'west-coast',
      'Western Bulldogs': 'western-bulldogs',
    };
    const slugs = Object.keys(expected).map(clubSlug);
    expect(slugs).toEqual(Object.values(expected));
    expect(new Set(slugs).size).toBe(18);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
    expect(clubChainsHref('club:4b85a7ef', 'Richmond', 'public')).toBe(
      '/afl/trades/clubs/richmond'
    );
    expect(clubChainsHref('club:4b85a7ef', 'Richmond')).toBe(
      '/dev/afl-trade-stories/clubs/club%3A4b85a7ef'
    );
  });

  it('shows the latest year by default, and every year once a club is chosen', () => {
    expect(parseTradesListQuery({}, stories)).toEqual({
      year: 2025,
      club: null,
      sort: 'newest',
      trade: null,
    });
    expect(parseTradesListQuery({ club: 'geelong' }, stories)).toEqual({
      year: null,
      club: 'geelong',
      sort: 'newest',
      trade: null,
    });
    expect(parseTradesListQuery({ year: 'all' }, stories).year).toBeNull();
    expect(
      parseTradesListQuery({ year: '2024', club: 'Geelong', sort: 'biggest' }, stories)
    ).toEqual({ year: 2024, club: 'geelong', sort: 'biggest', trade: null });
  });

  it('ignores a year, club or sort it does not know', () => {
    expect(
      parseTradesListQuery({ year: '1999', club: 'fitzroy', sort: 'worst', trade: 'nope' }, stories)
    ).toEqual({ year: 2025, club: null, sort: 'newest', trade: null });
    expect(parseTradesListQuery({ year: ['2024', '2025'] }, stories).year).toBe(2024);
  });

  it('names what it ignored, so the page can say the filter was not recognised', () => {
    expect(
      tradesListUnrecognised(
        { year: '1999', club: 'fitzroy', sort: 'worst', trade: 'nope' },
        stories
      )
    ).toEqual(['year 1999', 'club fitzroy', 'order worst', 'trade nope']);
    expect(
      tradesListUnrecognised({ year: 'all', club: 'Geelong', sort: 'newest', trade: 't3' }, stories)
    ).toEqual([]);
    expect(tradesListUnrecognised({ year: '2024,2025', club: '' }, stories)).toEqual([]);
    expect(tradesListUnrecognised({ year: '2024,1999' }, stories)).toEqual(['year 1999']);
    expect(tradesListUnrecognised({ club: 'x'.repeat(80) }, stories)).toEqual([
      `club ${'x'.repeat(40)}…`,
    ]);
  });

  it('reads several years, newest first, and writes them back', () => {
    expect(parseTradesListQuery({ year: '2024,2025', club: 'geelong' }, stories)).toEqual({
      year: null,
      years: [2025, 2024],
      club: 'geelong',
      sort: 'newest',
      trade: null,
    });
    // One known year of several is just that year.
    expect(parseTradesListQuery({ year: '2024,1999' }, stories)).toEqual({
      year: 2024,
      club: null,
      sort: 'newest',
      trade: null,
    });
    const query = { year: null, years: [2025, 2024], club: 'geelong', sort: 'newest' } as const;
    expect(tradesListHref(query)).toBe('/afl/trades?year=2025%2C2024&club=geelong');
    expect(filterTrades(stories, query).map(({ tradeId }) => tradeId)).toEqual(['t1', 't3']);
  });

  it('combines year and club, and sorts by the biggest swing', () => {
    const ids = (query: Parameters<typeof filterTrades>[1]) =>
      filterTrades(stories, query).map(({ tradeId }) => tradeId);
    expect(ids({ year: 2025, club: null, sort: 'newest' })).toEqual(['t1', 't2']);
    expect(ids({ year: null, club: 'geelong', sort: 'newest' })).toEqual(['t1', 't3']);
    expect(ids({ year: 2024, club: 'geelong', sort: 'newest' })).toEqual(['t3']);
    expect(ids({ year: 2025, club: 'sydney', sort: 'newest' })).toEqual([]);
    expect(ids({ year: null, club: null, sort: 'biggest' })).toEqual(['t4', 't2', 't3', 't1']);
  });

  it('writes an address that reads back as the same query', () => {
    for (const query of [
      { year: 2024, club: 'geelong', sort: 'biggest', trade: null },
      { year: null, club: null, sort: 'newest', trade: 't3' },
      { year: 2025, club: 'western-bulldogs', sort: 'newest', trade: 't2' },
    ] as const) {
      const href = tradesListHref(query);
      expect(href.startsWith('/afl/trades?')).toBe(true);
      const params = Object.fromEntries(new URLSearchParams(href.split('?')[1]));
      expect(parseTradesListQuery(params, stories)).toEqual(query);
    }
  });

  it('keeps the previewed trade in the address, and leaves it out when none is chosen', () => {
    expect(parseTradesListQuery({ year: '2024', trade: 't3' }, stories).trade).toBe('t3');
    expect(tradesListHref({ year: 2024, club: null, sort: 'newest' })).toBe(
      '/afl/trades?year=2024'
    );
    expect(tradesListHref({ year: 2024, club: null, sort: 'newest', trade: 't3' })).toBe(
      '/afl/trades?year=2024&trade=t3'
    );
  });

  it('ranks the biggest wins, one per trade, leaving out provisional results', () => {
    expect(biggestWins(stories, 2).map(({ clubName, net }) => [clubName, net])).toEqual([
      ['Western Bulldogs', 80],
      ['Geelong', 40],
    ]);
  });
  it('ranks clubs on a ladder by their combined result, with a record', () => {
    const ladder = tradeLadder(stories);
    expect(ladder.map(({ name, net }) => [name, net])).toEqual([
      ['GWS', 190],
      ['Western Bulldogs', 80],
      ['Geelong', 50],
      ['Carlton', -120],
      ['Sydney', -200],
    ]);
    expect(ladder.reduce((sum, { net }) => sum + net, 0)).toBe(0);
    const geelong = ladder.find(({ slug }) => slug === 'geelong')!;
    expect([geelong.ahead, geelong.behind, geelong.provisional]).toEqual([2, 0, false]);
    expect(ladder.find(({ slug }) => slug === 'gws')!.provisional).toBe(true);
  });

  it('splits the ladder by trade year, and the years add back up to the whole ladder', () => {
    const byYear = tradeLadderByYear(stories);
    expect(byYear.map(({ year }) => year)).toEqual([2024, 2025]);
    expect(byYear[0]!.rows.map(({ name, net }) => [name, net])).toEqual([
      ['GWS', 200],
      ['Geelong', 40],
      ['Carlton', -40],
      ['Sydney', -200],
    ]);
    expect(combineLadders(byYear.map(({ rows }) => rows))).toEqual(tradeLadder(stories));
    expect(combineLadders([byYear[1]!.rows])).toEqual(byYear[1]!.rows);
  });

  it('leaves a projected trade out of the ladder and the biggest wins, but sums projected net by club', () => {
    const projectedOne = trade(
      't5',
      2026,
      [
        ['Sydney', 500],
        ['Carlton', -500],
      ],
      false,
      true
    );
    const projectedTwo = trade(
      't6',
      2026,
      [
        ['Geelong', 300],
        ['GWS', -300],
      ],
      false,
      true
    );
    const projectedThree = trade(
      't7',
      2026,
      [
        ['Geelong', 250],
        ['Carlton', -250],
      ],
      false,
      true
    );
    const withProjection = [projectedOne, projectedTwo, projectedThree, ...stories];
    expect(tradeLadder(withProjection)).toEqual(tradeLadder(stories));
    expect(biggestWins(withProjection, 6)).toEqual(biggestWins(stories, 6));
    expect(tradeYearSummaries(withProjection)[0]).toMatchObject({
      year: 2026,
      trades: 3,
      winnerTrades: 2,
      biggest: null,
      projectedBiggest: { name: 'Geelong', slug: 'geelong', net: 550 },
      runnerUp: { name: 'Sydney', slug: 'sydney', net: 500 },
    });
    // A settled year has no projection to fall back on.
    expect(tradeYearSummaries(withProjection)[1]!.projectedBiggest).toBeNull();
    expect(
      filterTrades(withProjection, { year: null, club: null, sort: 'biggest' })[0]!.tradeId
    ).toBe('t5');
  });

  it('summarises each year with the club that has the biggest net win, its trade count and runner-up', () => {
    const multiTradeSeason = [
      trade('m1', 2025, [
        ['Geelong', 55],
        ['Sydney', -55],
      ]),
      trade('m2', 2025, [
        ['Geelong', 45],
        ['GWS', -45],
      ]),
      ...stories,
    ];
    expect(
      tradeYearSummaries(multiTradeSeason).map(
        ({ year, trades, winnerTrades, biggest, runnerUp }) => [
          year,
          trades,
          winnerTrades,
          biggest?.name,
          biggest?.net,
          runnerUp?.name,
        ]
      )
    ).toEqual([
      [2025, 4, 3, 'Geelong', 110, 'Western Bulldogs'],
      [2024, 2, 1, 'GWS', 200, 'Geelong'],
    ]);
  });
});
