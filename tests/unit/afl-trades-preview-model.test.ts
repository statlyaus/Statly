import { describe, expect, it } from 'vitest';

import type { TradesListQuery } from '@/components/aflTradeStory/tradesListQuery';
import { clubSlug, filterTrades } from '@/components/aflTradeStory/tradesListQuery';
import {
  clubCounts,
  clubTotals,
  rowSides,
  samePlayerTrades,
  openTrade,
  yearCounts,
} from '@/components/aflTradeStory/tradesPreviewModel';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/** The list's preview panel: which trade it shows, the rail's counts and the "Where next" links. */

const trade = (
  tradeId: string,
  year: number,
  clubs: [string, number, string[]][]
): AflTradeStorySampleSummary => ({
  tradeId,
  year,
  clubNames: clubs.map(([name]) => name),
  clubIds: clubs.map(([name]) => `club:${clubSlug(name)}`),
  results: clubs.map(([clubName, net, received]) => ({
    clubId: `club:${clubSlug(clubName)}`,
    clubName,
    net,
    provisional: false,
    projected: false,
    received,
    receivedValues: received.map(() => null),
    line: [{ season: null, net }],
  })),
});

const grundyOut = trade('grundy-22', 2022, [
  ['Melbourne', -62.3, ['Brodie Grundy']],
  ['Collingwood', 62.3, ['2022 pick 13']],
]);
const grundyIn = trade('grundy-23', 2023, [
  ['Melbourne', -68.7, ['2024 round 2 (Sydney)', '2023 pick 46']],
  ['Sydney', 68.7, ['Brodie Grundy']],
]);
const pickTwice = trade('pick-23', 2023, [
  ['Hawthorn', 34.8, ['2023 pick 46', '2024 round 4 (Sydney)']],
  ['Sydney', -34.8, ['2023 pick 53']],
]);
const stories = [grundyIn, pickTwice, grundyOut];

describe('trade list preview', () => {
  it('opens the named trade while the filters list it, else the first row', () => {
    const open = (at: Partial<TradesListQuery>, from = stories) =>
      openTrade(from, { year: null, club: null, sort: 'newest', trade: null, ...at })?.tradeId;
    expect(open({})).toBe('grundy-23');
    expect(open({ trade: 'pick-23' })).toBe('pick-23');
    expect(open({ trade: 'pick-23', club: 'melbourne' })).toBe('grundy-23');
    // A search that leaves the open trade out of the list does not close it.
    expect(open({ trade: 'pick-23', search: 'grundy' })).toBe('pick-23');
    expect(open({ trade: 'pick-23' }, [])).toBeUndefined();
  });

  it('finds the same player in other trades, never matching on a pick', () => {
    expect(samePlayerTrades(stories, grundyIn)).toEqual([
      { player: 'Brodie Grundy', story: grundyOut },
    ]);
    // "2023 pick 46" is in two trades, but a pick is not a player.
    expect(samePlayerTrades(stories, pickTwice)).toEqual([]);
  });

  it('counts trades per year for the chosen club, and per club for the chosen year', () => {
    expect(yearCounts(stories, null)).toEqual({
      all: 3,
      byYear: new Map([
        [2023, 2],
        [2022, 1],
      ]),
    });
    expect(yearCounts(stories, 'sydney')).toEqual({ all: 2, byYear: new Map([[2023, 2]]) });
    expect(clubCounts(stories, 2023)).toEqual({
      all: 2,
      bySlug: new Map([
        ['melbourne', 1],
        ['sydney', 2],
        ['hawthorn', 1],
      ]),
    });
    expect(clubCounts(stories, null).bySlug.get('melbourne')).toBe(2);
  });

  it("totals a club's trades and its combined result over every year", () => {
    const sydney = clubTotals(stories, 'sydney');
    expect(sydney.trades).toBe(2);
    expect(sydney.net).toBeCloseTo(33.9);
    expect(clubTotals(stories, 'fitzroy')).toEqual({ trades: 0, net: 0 });
  });

  it('counts the same trades as the list, a trade no season has followed yet included', () => {
    const projected = {
      ...trade('later', 2026, [
        ['Sydney', 9, ['2026 pick 4']],
        ['Hawthorn', -9, ['Someone']],
      ]),
    };
    const withProjected = [
      ...stories,
      { ...projected, results: projected.results!.map((row) => ({ ...row, projected: true })) },
    ];
    const listed = filterTrades(withProjected, { year: null, club: 'sydney', sort: 'newest' });
    const totals = clubTotals(withProjected, 'sydney');
    expect(totals.trades).toBe(listed.length);
    expect(totals.trades).toBe(3);
    // The result leaves the projection out, as the ladder does.
    expect(totals.net).toBeCloseTo(33.9);
  });

  it("leads a row with the chosen club's side, else the club ahead", () => {
    expect(rowSides(grundyIn, null)?.lead.clubName).toBe('Sydney');
    expect(rowSides(grundyIn, 'melbourne')?.lead.clubName).toBe('Melbourne');
    expect(rowSides(grundyIn, 'melbourne')?.others.map(({ clubName }) => clubName)).toEqual([
      'Sydney',
    ]);
    // A club not in the trade leaves the club ahead in front.
    expect(rowSides(pickTwice, 'melbourne')?.lead.clubName).toBe('Hawthorn');
    expect(rowSides({ ...grundyIn, results: [] }, null)).toBeNull();
  });
});
