import { describe, expect, it } from 'vitest';

import { biggestWins } from '@/components/aflTradeStory/tradesListQuery';
import {
  clubLineColour,
  winsDeckCards,
  winsDeckSummary,
} from '@/components/aflTradesHome/winsDeckModel';
import { behindMarks } from '@/components/aflTradesHome/winsDeckDraw';
import { createAflTradeStoryBundleSource } from '@/server/aflTradeIntelligence/development/tradeStoryBundle';
import type { AflTradeStoryListResult } from '@/server/aflTradeIntelligence/development/tradeStoryListResults';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import { sampleTradeStoryBundle } from '../fixtures/aflTradeStorySampleBundle';

/** The home page's deck of the biggest wins: what each card says and draws. */

const result = (
  clubName: string,
  net: number,
  received: [string, number | null][],
  line: [number | null, number][]
): AflTradeStoryListResult => ({
  clubId: `club:${clubName}`,
  clubName,
  net,
  provisional: false,
  projected: false,
  received: received.map(([label]) => label),
  receivedValues: received.map(([, value]) => value),
  line: line.map(([season, value]) => ({ season, net: value })),
});

const story = (
  tradeId: string,
  year: number,
  results: AflTradeStoryListResult[]
): AflTradeStorySampleSummary => ({
  tradeId,
  year,
  clubNames: results.map(({ clubName }) => clubName),
  clubIds: results.map(({ clubId }) => clubId),
  results,
});

const stKilda = story('stk-19', 2019, [
  result(
    'St Kilda',
    180.4,
    [
      ['Dougal Howard', 79.2],
      ['2019 pick 10 (Port Adelaide)', 196.8],
      ['Paddy Ryder', 33],
      ['2020 round 4 (Port Adelaide)', 0],
    ],
    [
      [null, 35.4],
      [2020, 112.4],
      [2021, 149.3],
    ]
  ),
  result('Port Adelaide', -180.4, [['2019 pick 12 (Essendon)', 128.6]], [[null, -35.4]]),
]);

const adelaide = story('ade-22', 2022, [
  result('Brisbane Lions', -35.1, [['2023 round 4 (Fremantle)', 0]], [[null, 0]]),
  result(
    'Adelaide',
    158.8,
    [
      ['2023 round 2 (North Melbourne)', 99],
      ['2022 pick 59 (North Melbourne)', 24.7],
      ['2022 pick 56 (Collingwood)', 35.1],
    ],
    [[null, 22.7]]
  ),
  result('North Melbourne', -123.8, [['2022 pick 23 (Adelaide)', 0]], [[null, 0]]),
]);

describe('the deck of the biggest wins', () => {
  const [stk, ade] = winsDeckCards(biggestWins([stKilda, adelaide], 6));

  it('names the trade, the winner and its result', () => {
    expect(stk).toMatchObject({
      clubName: 'St Kilda',
      net: '+180.4',
      year: 2019,
      heading: '2019 trade with Port Adelaide',
      href: expect.stringMatching(/^\/afl\/trades\//u),
    });
    expect(ade?.heading).toBe('2022 trade with Brisbane Lions and North Melbourne');
  });

  it('lists what came in, biggest first, sharing a row past three, then what went the other way', () => {
    expect(stk?.rows).toEqual([
      { label: '2019 pick 10 (Port Adelaide)', value: '+196.8', other: false },
      { label: 'Dougal Howard', value: '+79.2', other: false },
      { label: '2 more', value: '+33.0', other: false },
      // What came in (309.0) less the net (180.4): exactly what Port Adelaide's assets earned.
      { label: 'What Port Adelaide got', value: '−128.6', other: true },
    ]);
    expect(stk?.otherDetail).toBe('2019 pick 12 (Essendon)');
    // With more than one other club, the row is what the winner gave, not what they all got.
    expect(ade?.rows.at(-1)).toEqual({ label: 'What Adelaide gave', value: '0.0', other: true });
    expect(ade?.otherDetail).toBeUndefined();
  });

  it('flags when rounded row values differ from the rounded headline net', () => {
    const rounded = story('col-19', 2019, [
      result(
        'Collingwood',
        141.61,
        [
          ['Darcy Cameron', 116.64],
          ['2019 pick 62', 25.43],
        ],
        [[null, 21.4]]
      ),
      result('Sydney', -141.61, [['2019 pick 56 (Collingwood)', 0.46]], [[null, -21.4]]),
    ]);
    const [col] = winsDeckCards(biggestWins([rounded], 6));
    expect(col?.otherDetail).toBe('2019 pick 56');
    expect(col?.roundedSumDiffers).toBe(true);
  });

  it('draws the net at the trade and at each season end, read as words', () => {
    expect(stk?.points).toEqual([
      { mark: 'Trade', reading: 'At the trade', net: 35.4, value: '+35.4', standing: 'ahead' },
      { mark: '2020', reading: 'After 2020', net: 112.4, value: '+112.4', standing: 'ahead' },
      { mark: '2021', reading: 'After 2021', net: 149.3, value: '+149.3', standing: 'ahead' },
    ]);
  });

  it('marks a season the winner was behind apart from a level one, as the values read', () => {
    const slow = story('gws-18', 2018, [
      result(
        'Greater Western Sydney',
        60.2,
        [['Tim Taranto', 120.4]],
        [
          [null, 0],
          [2019, -12.34],
          [2020, -0.04],
          [2021, 60.2],
        ]
      ),
      result('Sydney', -60.2, [['2018 pick 2', 60.2]], [[null, 0]]),
    ]);
    const [gws] = winsDeckCards(biggestWins([slow], 6));
    expect(gws?.points.map(({ value, standing }) => [value, standing])).toEqual([
      ['0.0', 'level'],
      ['−12.3', 'behind'],
      // Shown as 0.0, so drawn level too.
      ['0.0', 'level'],
      ['+60.2', 'ahead'],
    ]);
  });

  it('draws every card on one scale: the biggest net on the deck', () => {
    expect(stk?.scaleTop).toBe(149.3);
    expect(ade?.scaleTop).toBe(149.3);
  });

  it('sums up what the chart shows before reading its values', () => {
    expect(winsDeckSummary(stk!)).toBe(
      'The band shows St Kilda’s net PAV from the 2019 trade: +35.4 at the trade, rising to +149.3 after 2021. ' +
        'At the trade +35.4, after 2020 +112.4, after 2021 +149.3.'
    );
    expect(winsDeckSummary(ade!)).toBe(
      'The band shows Adelaide’s net PAV from the 2022 trade: +22.7 at the trade.'
    );
  });

  it('says how many seasons the winner was behind', () => {
    const slow = story('gws-18', 2018, [
      result(
        'Greater Western Sydney',
        60.2,
        [['Tim Taranto', 120.4]],
        [
          [null, 0],
          [2019, -12.34],
          [2020, 60.2],
        ]
      ),
      result('Sydney', -60.2, [['2018 pick 2', 60.2]], [[null, 0]]),
    ]);
    const [gws] = winsDeckCards(biggestWins([slow], 6));
    expect(winsDeckSummary(gws!)).toContain(
      'from the 2018 trade: 0.0 at the trade, rising to +60.2 after 2020. ' +
        'Greater Western Sydney were behind at the end of one season.'
    );
  });

  it('draws the lines from the other club in to the winner, black clubs by their second colour', () => {
    expect(stk?.fromColour).toBe(clubLineColour('Port Adelaide'));
    expect(stk?.toColour).toBe(clubLineColour('St Kilda'));
    expect(clubLineColour('St Kilda')).not.toBe('#000000');
    expect(clubLineColour('Collingwood')).toBe('#000000');
  });
});

describe('the trade list results the deck reads', () => {
  const { stories } = createAflTradeStoryBundleSource(sampleTradeStoryBundle(), {
    audience: 'public',
  }).list();

  it("give each received asset its value, and the club's net at the trade and each season end", () => {
    for (const { results } of stories) {
      for (const result of results ?? []) {
        expect(result.receivedValues).toHaveLength(result.received.length);
        expect(result.line[0]?.season).toBeNull();
        const seasons = result.line.slice(1).map(({ season }) => season);
        expect(seasons).toEqual([...seasons].sort());
        if (seasons.length > 0 && !result.provisional)
          expect(result.line.at(-1)?.net).toBeCloseTo(result.net, 6);
      }
    }
  });

  it('values both sides of a two-club trade alike: what one gave is what the other got', () => {
    const settled = stories.filter(
      ({ results }) =>
        results?.length === 2 &&
        results.every(
          ({ provisional, receivedValues }) => !provisional && !receivedValues.includes(null)
        )
    );
    expect(settled.length).toBeGreaterThan(0);
    for (const { results } of settled) {
      const [one, other] = results!;
      const got = (result: AflTradeStoryListResult) =>
        result.receivedValues.reduce<number>((sum, value) => sum + (value ?? 0), 0);
      expect(got(one!) - one!.net).toBeCloseTo(got(other!), 6);
    }
  });
});

it('says neither ahead nor behind at a point where a value was not in yet, on either side', () => {
  const pending = <T extends object>(point: T) => ({ ...point, pending: true as const });
  const winner = result(
    'Geelong',
    20,
    [['Someone', 20]],
    [
      [null, -4],
      [2020, -3],
      [2021, 20],
    ]
  );
  const other = result(
    'Carlton',
    -20,
    [['Pick', 0]],
    [
      [null, 4],
      [2020, 3],
      [2021, -20],
    ]
  );
  const trade = story('early-once', 2019, [
    { ...winner, line: [pending(winner.line[0]!), ...winner.line.slice(1)] },
    { ...other, line: [other.line[0]!, pending(other.line[1]!), other.line[2]!] },
  ]);
  const [card] = winsDeckCards(biggestWins([trade], 1));
  expect(card!.points.map(({ standing }) => standing)).toEqual(['early', 'early', 'ahead']);
  expect(behindMarks(card!.points, card!.scaleTop)).toEqual([]);
  expect(winsDeckSummary(card!)).toContain(
    'Part of the trade had no value yet at the trade and after 2020.'
  );
  expect(winsDeckSummary(card!)).not.toContain('behind');
});

it('carries the missing value from the sealed lines, and only where there is one', () => {
  const lines = createAflTradeStoryBundleSource(sampleTradeStoryBundle(), { audience: 'public' })
    .list()
    .stories.find(({ tradeId }) => tradeId === 'trade:2020-gws-gee')!
    .results!.map(({ line }) => line);
  for (const line of lines) {
    expect(line[0]).toHaveProperty('pending', true);
    expect(line.at(-1)).not.toHaveProperty('pending');
  }
});
