import { describe, expect, it } from 'vitest';

import { selectFeaturedTrades } from '@/components/aflTradesHome/featuredTrades';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

const makeTrade = ({
  id,
  year,
  toClub,
  fromClub,
  net,
  received,
  receivedValues = [],
  projected = false,
  provisional = false,
  line = [0, net / 2, net],
}: {
  id: string;
  year: number;
  toClub: string;
  fromClub: string;
  net: number;
  received: string[];
  receivedValues?: (number | null)[];
  projected?: boolean;
  provisional?: boolean;
  line?: number[];
}): AflTradeStorySampleSummary => ({
  tradeId: id,
  year,
  clubNames: [toClub, fromClub],
  clubIds: [`club:${toClub}`, `club:${fromClub}`],
  results: [
    {
      clubId: `club:${toClub}`,
      clubName: toClub,
      net,
      provisional,
      projected,
      received,
      receivedValues,
      line: line.map((point, index) => ({
        season: index === 0 ? null : year + index,
        net: point,
      })),
    },
    {
      clubId: `club:${fromClub}`,
      clubName: fromClub,
      net: -net,
      provisional,
      projected,
      received: [`${year} pick 12`],
      receivedValues: [],
      line: line.map((point, index) => ({
        season: index === 0 ? null : year + index,
        net: -point,
      })),
    },
  ],
});

describe('selectFeaturedTrades', () => {
  it('picks four standout trades spread across distinct years, excluding projections and provisional deals', () => {
    const stories = [
      makeTrade({
        id: 't-2019',
        year: 2019,
        toClub: 'Brisbane Lions',
        fromClub: 'Fremantle',
        net: 78.2,
        received: ['Lachie Neale', '2018 pick 30'],
      }),
      makeTrade({
        id: 't-2020',
        year: 2020,
        toClub: 'Geelong',
        fromClub: 'West Coast',
        net: 49.7,
        received: ['Tim Kelly'],
      }),
      makeTrade({
        id: 't-2021-cameron',
        year: 2021,
        toClub: 'Geelong',
        fromClub: 'GWS',
        net: 64.9,
        received: ['Jeremy Cameron'],
      }),
      makeTrade({
        id: 't-2021-other',
        year: 2021,
        toClub: 'Melbourne',
        fromClub: 'North Melbourne',
        net: 24.5,
        received: ['Ben Brown'],
      }),
      makeTrade({
        id: 't-2022',
        year: 2022,
        toClub: 'Adelaide',
        fromClub: 'Sydney',
        net: 51.2,
        received: ['Jordan Dawson'],
      }),
      makeTrade({
        id: 't-2023',
        year: 2023,
        toClub: 'Port Adelaide',
        fromClub: 'North Melbourne',
        net: 44.3,
        received: ['2022 pick 27', 'Jason Horne-Francis', 'Junior Rioli'],
        receivedValues: [null, 36, 18],
      }),
      makeTrade({
        id: 't-2024',
        year: 2024,
        toClub: 'Sydney',
        fromClub: 'Melbourne',
        net: 26.5,
        received: ['Brodie Grundy'],
      }),
      makeTrade({
        id: 't-2025-proj',
        year: 2025,
        toClub: 'Collingwood',
        fromClub: 'Port Adelaide',
        net: 99,
        received: ['Dan Houston'],
        projected: true,
      }),
      makeTrade({
        id: 't-2024-prov',
        year: 2024,
        toClub: 'Hawthorn',
        fromClub: 'Gold Coast',
        net: 88,
        received: ['Mabior Chol'],
        provisional: true,
      }),
    ];

    const picked = selectFeaturedTrades(stories, {
      count: 4,
      excludeTradeId: 't-2021-cameron',
    });

    expect(picked).toHaveLength(4);
    // Distinct years spanning earliest (2019) to latest settled (2024), excluding 2025 projected.
    expect(picked.map(({ year }) => year)).toEqual([2019, 2021, 2022, 2024]);
    expect(picked.map(({ tradeId }) => tradeId)).toEqual([
      't-2019',
      't-2021-other',
      't-2022',
      't-2024',
    ]);
    expect(picked[0]).toEqual({
      tradeId: 't-2019',
      year: 2019,
      href: '/afl/trades/t-2019',
      label: 'Lachie Neale',
      toClub: 'Brisbane Lions',
      fromClub: 'Fremantle',
      net: 78.2,
      curve: [0, 39.1, 78.2],
    });
  });

  it('prefers the highest-valued named player over picks for the headline label', () => {
    const stories = [
      makeTrade({
        id: 't-2023-picks-only',
        year: 2023,
        toClub: 'Geelong',
        fromClub: 'Carlton',
        net: 55,
        received: ['2023 pick 7'],
      }),
      makeTrade({
        id: 't-2023-player',
        year: 2023,
        toClub: 'Port Adelaide',
        fromClub: 'North Melbourne',
        net: 44.3,
        received: ['2022 pick 27', 'Junior Rioli', 'Jason Horne-Francis'],
        receivedValues: [null, 18, 36],
      }),
    ];

    const [picked] = selectFeaturedTrades(stories, { count: 4 });
    expect(picked?.tradeId).toBe('t-2023-player');
    expect(picked?.label).toBe('Jason Horne-Francis');
  });

  it('returns an empty list when no settled trades are available', () => {
    expect(selectFeaturedTrades([])).toEqual([]);
  });
});
