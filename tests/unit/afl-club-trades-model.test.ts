import { describe, expect, it } from 'vitest';

import { clubPosters } from '@/components/aflClubTrades/clubPoster';
import {
  chartScale,
  clubRivals,
  clubTotals,
  namedChains,
  openingTrade,
  quietYears,
  tradeLabel,
  type ClubTrade,
  type ClubTradeAsset,
} from '@/components/aflClubTrades/clubTradesModel';
import { buildAflTradeClubPage } from '@/server/aflTradeIntelligence/valuation/clubTradePage';

import {
  CLUB_TRADE_WORLD_CLUBS,
  clubTradeWorld,
  clubTradeWorldId,
} from '../fixtures/aflClubTradeWorld';

let made = 0;
const asset = (over: Partial<ClubTradeAsset>): ClubTradeAsset => ({
  id: `a${made++}`,
  pick: null,
  player: null,
  pav: 0,
  share: false,
  unused: false,
  at: null,
  ...over,
});
const player = (name: string, pav: number) => asset({ player: name, pav });
const drafted = (name: string, pav: number, over: Partial<ClubTradeAsset> = {}) =>
  asset({ pick: '2024 pick 40 (Carlton)', player: name, pav, ...over });

const trade = (over: Partial<ClubTrade>): ClubTrade => {
  const net = over.net ?? 0;
  return {
    id: `t${made++}`,
    year: 2024,
    net,
    provisional: false,
    projected: false,
    early: false,
    clubs: [{ name: 'Carlton', net }],
    got: [],
    gave: [],
    label: 'A trade',
    href: '/afl/trades/x',
    ...over,
  };
};

describe('the poster', () => {
  it('tells the best and the worst trade by their players', () => {
    const won = trade({
      net: 40,
      got: [drafted("Jo O'Brien", 60)],
      gave: [player('Max Lee', 20)],
    });
    const lost = trade({
      net: -30,
      year: 2021,
      got: [player('Ty Ng', 5)],
      gave: [drafted('Zac Day', 35, { at: 'Sydney' })],
    });
    const { best, worst } = clubPosters('Essendon', [lost, won]);
    expect(best!.lines.join(' ').replace(/\u00a0/gu, ' ')).toBe('jo o’brien for max lee.');
    expect(best!.text).toBe('The pick Essendon got became Jo O’Brien. They sent Carlton Max Lee.');
    expect(best!.among).toBe('the best of 2 results since 2021');
    expect(worst!.text).toBe(
      'Essendon got Ty Ng from Carlton. The pick they sent Carlton became Zac Day (at Sydney).'
    );
  });

  it('names a player once however many picks went into his bid', () => {
    const { best } = clubPosters('Brisbane', [
      trade({
        net: 30,
        got: [
          drafted('Levi Ash', 45, { share: true }),
          drafted('Levi Ash', 31, { share: true }),
          asset({ pick: '2024 pick 60 (Carlton)', unused: true }),
        ],
        gave: [player('Max Lee', 20)],
      }),
    ]);
    expect(best!.lines.join(' ').replace(/\u00a0/gu, ' ')).toBe('levi ash for max lee.');
    expect(best!.text).toContain(
      'Two of the three picks Brisbane got helped match the bid for Levi Ash.'
    );
  });

  it('counts a bid’s picks apart from the drafted ones, and names a trade as the chart does', () => {
    const bid = trade({
      net: -30,
      got: [player('Ty Ng', 5)],
      gave: [
        drafted('Zac Day', 40, { at: 'Sydney' }),
        drafted('Al Fox', 30, { share: true }),
        drafted('Bo Kay', 2),
      ],
    });
    const { worst } = clubPosters('Essendon', [bid]);
    expect(worst!.text).toBe(
      'Essendon got Ty Ng from Carlton. One of the three picks they sent Carlton became Zac Day (at Sydney). Another helped match the bid for Al Fox.'
    );
    expect(tradeLabel(bid)).toBe('Zac Day');
  });

  it('never headlines a player the club passed on before he was drafted', () => {
    const { best } = clubPosters('Essendon', [
      trade({
        net: 7,
        got: [
          drafted('Will L', 30, { at: 'Port Adelaide' }),
          drafted('Jed A', 28, { at: 'Melbourne' }),
        ],
        gave: [player('Max Lee', 20)],
      }),
    ]);
    expect(best!.lines.join(' ').replace(/\u00a0/gu, ' ')).toBe('two picks for max lee.');
    expect(best!.text).toContain('became Will L (at Port Adelaide) and Jed A (at Melbourne).');
  });

  it('says a lapsed pick was not used, and only a waiting one has not become a player yet', () => {
    const lapsed = asset({ pick: '2024 pick 60 (Carlton)', unused: true });
    const waiting = asset({ pick: '2027 round 1 (Carlton)', pav: 10 });
    const gave = [player('Max Lee', -20)];
    const text = (got: ClubTradeAsset[]) =>
      clubPosters('Essendon', [trade({ net: 5, got, gave })]).best!.text;
    expect(text([lapsed])).toContain('The pick Essendon got was not used.');
    expect(text([lapsed, waiting])).toContain(
      'One of the two picks Essendon got has not become a player yet.'
    );
  });

  it('never headlines a player the club gave up a pick for and then drafted itself', () => {
    const back = drafted('Finn M', 0, { share: true, at: 'Essendon' });
    const poster = (gave: ClubTradeAsset[]) => {
      const { best } = clubPosters('Essendon', [
        trade({ net: 104, got: [player('Sam F', 104)], gave }),
      ]);
      return [best!.lines.join(' ').replace(/\u00a0/gu, ' '), best!.text];
    };
    expect(poster([back, asset({ pick: '2024 pick 60 (Carlton)', unused: true })])).toEqual([
      'sam f for two picks.',
      'Essendon got Sam F from Carlton. One of the two picks they sent Carlton helped match the bid for Finn M (back at Essendon).',
    ]);
    // Someone else the pick became is the one to tell of, even if worth less.
    expect(poster([{ ...back, pav: 9 }, drafted('Ty Ng', 4)])).toEqual([
      'sam f for ty ng.',
      'Essendon got Sam F from Carlton. One of the two picks they sent Carlton became Ty Ng.',
    ]);
  });

  it('names the club when it got nothing to open with', () => {
    const { worst } = clubPosters('Essendon', [trade({ net: -20, gave: [player('Max Lee', 20)] })]);
    expect(worst!.text).toBe('Essendon sent Carlton Max Lee.');
  });

  it('leaves out trades too early to call or projected, and a side with no result', () => {
    expect(
      clubPosters('Essendon', [
        trade({ net: 90, early: true }),
        trade({ net: -90, projected: true }),
        trade({ net: 0.04 }),
      ])
    ).toEqual({ best: null, worst: null });
  });
});

describe('the other clubs', () => {
  it('names and values each one’s part of a trade between several by what passed between them', () => {
    const several = trade({
      net: 10.6,
      clubs: [
        { name: 'Carlton', net: -10.4 },
        { name: 'St Kilda', net: 21 },
      ],
      got: [
        drafted('Tom Gross', 40, { other: 'Carlton' }),
        drafted('Luamon Lual', 21, { other: 'St Kilda' }),
      ],
      gave: [drafted('Jordan Croft', 50.4, { other: 'Carlton' })],
    });
    expect(
      clubRivals([several]).map(({ name, net, trades }) => [name, net, trades[0]!.label])
    ).toEqual([
      ['St Kilda', 21, 'Luamon Lual'],
      ['Carlton', -10.4, 'Jordan Croft'],
    ]);
  });

  it('waits for a season before counting a trade', () => {
    expect(clubRivals([trade({ net: 9, projected: true })])).toEqual([]);
  });
});

describe('the totals and the chart', () => {
  it('counts results as the trade ladder does', () => {
    expect(
      clubTotals([
        trade({ net: 10, year: 2019 }),
        trade({ net: -4, year: 2025 }),
        trade({ net: 0.04 }),
        trade({ net: 3, early: true, provisional: true }),
        trade({ net: 50, projected: true, year: 2026 }),
      ])
    ).toEqual({
      net: 9.04,
      provisional: true,
      won: 1,
      lost: 1,
      level: 1,
      open: 2,
      years: [2019, 2025],
    });
  });

  it('opens on the second-biggest win, and on what there is without one', () => {
    const [first, second] = [trade({ net: 9 }), trade({ net: 7 })];
    expect(openingTrade([trade({ net: 1 }), first, second])).toBe(second);
    expect(openingTrade([first])).toBe(first);
    const open = trade({ projected: true });
    expect(openingTrade([open])).toBe(open);
  });

  it('keeps its scale when every trade is a loss or level', () => {
    for (const net of [-20, 0]) {
      const { span, lines } = chartScale([trade({ net })]);
      expect(span).toBeGreaterThan(0);
      expect(lines.every((value) => value < 0)).toBe(true);
    }
    expect(quietYears([2019, 2020, 2023])).toEqual([2021, 2022]);
  });
});

describe('the chains', () => {
  const chain = (over: object) => ({
    links: [],
    net: 0,
    got: [],
    gave: [],
    redated: 0,
    tradeIds: [] as string[],
    ...over,
  });

  it('go by the player the club ended with, never one it traded away again, else by their years', () => {
    const trades = [trade({ id: 'a', year: 2021 }), trade({ id: 'b', year: 2023 })];
    const names = namedChains(
      [
        chain({
          tradeIds: ['a', 'b'],
          got: [player('Jo Hill', 50), player('Ty Ng', 20)],
          gave: [player('Jo Hill', 10)],
        }),
        chain({ tradeIds: ['a', 'b'] }),
        chain({ tradeIds: ['a', 'a'] }),
      ],
      trades
    ).map(({ name }) => name);
    expect(names).toEqual(['Ty Ng', '2021 to 2023', '2021']);
  });
});

it('gives all 18 clubs in a made-up league a poster that names no player twice', () => {
  for (const club of CLUB_TRADE_WORLD_CLUBS) {
    const { trades, chains } = buildAflTradeClubPage(
      clubTradeWorld.lines,
      clubTradeWorldId(club),
      clubTradeWorld.names
    );
    const rows = trades.map((row) => ({ ...row, label: tradeLabel(row), href: row.id }));
    for (const poster of Object.values(clubPosters(club, rows))) {
      if (poster === null) continue;
      expect(poster.lines.length).toBeLessThanOrEqual(4);
      expect(poster.text).toMatch(/^[A-Z].*\.$/u);
      expect(poster.text).not.toMatch(/undefined|null|NaN/u);
    }
    const names = namedChains(chains, rows).map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
  }
});
