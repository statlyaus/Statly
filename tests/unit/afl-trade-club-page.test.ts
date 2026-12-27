import { describe, expect, it } from 'vitest';

import {
  cameronChainLines,
  cameronChainNames,
} from '@/server/aflTradeIntelligence/development/tradeStorySampleChain';
import { buildAflTradeClubChains } from '@/server/aflTradeIntelligence/valuation/clubTradeChains';
import { buildAflTradeClubPage } from '@/server/aflTradeIntelligence/valuation/clubTradePage';
import type { AflTradeStoryAsset } from '@/server/aflTradeIntelligence/valuation/realizedTradeStoryContracts';
import { buildAflTradeStory } from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import {
  CLUB_TRADE_WORLD_CLUBS,
  clubTradeWorld,
  clubTradeWorldId,
} from '../fixtures/aflClubTradeWorld';

const structure = cameronChainLines.structure.content.trades;
const clubIds = [...new Set(structure.flatMap((trade) => trade.clubs.map(({ clubId }) => clubId)))];
const sum = (values: readonly (number | null)[]) =>
  values.reduce<number>((total, value) => total + (value ?? 0), 0);

describe.each(clubIds)('the trades page of %s', (clubId) => {
  const page = buildAflTradeClubPage(cameronChainLines, clubId, cameronChainNames);
  const chains = buildAflTradeClubChains(cameronChainLines, clubId, cameronChainNames);

  it('holds every one of its trades once, with the net and assets of the trade’s own page', () => {
    expect(page.trades.map(({ id }) => id).sort()).toEqual(
      structure
        .filter((trade) => trade.clubs.some((club) => club.clubId === clubId))
        .map(({ transactionId }) => transactionId)
        .sort()
    );
    for (const trade of page.trades) {
      const story = buildAflTradeStory(cameronChainLines, trade.id, cameronChainNames);
      const side = story.sides.find((candidate) => candidate.clubId === clubId)!;
      expect(trade.net).toBeCloseTo(
        story.nets.tradeAlone.find((net) => net.clubId === clubId)!.net,
        6
      );
      const values = (assets: readonly AflTradeStoryAsset[]) =>
        assets.map(({ value }) => (value.kind === 'known' ? value.pav : null)).sort();
      expect(trade.got.map(({ pav }) => pav).sort()).toEqual(values(side.received));
      expect(trade.gave.map(({ pav }) => pav).sort()).toEqual(values(side.gave));
    }
  });

  it('splits each net between the clubs it traded with, and adds up to it', () => {
    for (const trade of page.trades) {
      expect(sum(trade.clubs.map(({ net }) => net))).toBeCloseTo(trade.net, 5);
      expect(
        sum(trade.got.map(({ pav }) => pav)) - sum(trade.gave.map(({ pav }) => pav))
      ).toBeCloseTo(trade.net, 5);
    }
  });

  it('links a chain by picks the club got and passed on, each trade after the one that fed it', () => {
    expect(page.chains).toHaveLength(chains.chains.length);
    page.chains.forEach((chain, at) => {
      expect([...chain.tradeIds].sort()).toEqual(
        chains.chains[at]!.trades.map(({ tradeId }) => tradeId).sort()
      );
      expect(chain.links.length).toBeGreaterThan(0);
      for (const link of chain.links) {
        expect(chain.tradeIds.indexOf(link.from)).toBeLessThan(chain.tradeIds.indexOf(link.to));
        const from = page.trades.find(({ id }) => id === link.from)!;
        const to = page.trades.find(({ id }) => id === link.to)!;
        expect(from.got.map(({ id }) => id)).toEqual(expect.arrayContaining([...link.got]));
        expect(to.gave.map(({ id }) => id)).toEqual(expect.arrayContaining([...link.gave]));
      }
    });
  });

  it('ends a chain on what the club kept and gave up, which adds up to the chain’s net', () => {
    for (const chain of page.chains) {
      const made = page.trades.filter(({ id }) => chain.tradeIds.includes(id));
      if (made.some(({ projected }) => projected)) continue;
      expect(
        sum(chain.got.map(({ pav }) => pav)) - sum(chain.gave.map(({ pav }) => pav))
      ).toBeCloseTo(chain.net, 5);
    }
  });
});

describe('a club’s assets', () => {
  const assets = clubIds.flatMap((clubId) =>
    buildAflTradeClubPage(cameronChainLines, clubId, cameronChainNames).trades.flatMap((trade) => [
      ...trade.got,
      ...trade.gave,
    ])
  );

  it('names the player a pick became and keeps the pick beside him', () => {
    const became = assets.filter(({ pick, player }) => pick !== null && player !== null);
    expect(became.length).toBeGreaterThan(0);
    for (const { pav, unused } of became) {
      expect(pav).not.toBeNull();
      expect(unused).toBe(false);
    }
  });

  it('gives an asset with no value yet no player and no number', () => {
    for (const asset of assets.filter(({ pav }) => pav === null)) {
      if (asset.pick !== null) expect(asset.player).toBeNull();
      expect(asset.unused).toBe(false);
    }
  });
});

const pages = CLUB_TRADE_WORLD_CLUBS.map((club) =>
  buildAflTradeClubPage(clubTradeWorld.lines, clubTradeWorldId(club), clubTradeWorld.names)
);

describe.each(CLUB_TRADE_WORLD_CLUBS)('%s in a league of made-up trades', (club) => {
  const page = pages[CLUB_TRADE_WORLD_CLUBS.indexOf(club)]!;
  const worth = (assets: readonly { pav: number | null }[]) => sum(assets.map(({ pav }) => pav));

  it('adds up in every trade, whole and club by club', () => {
    expect(page.trades.length).toBeGreaterThan(0);
    for (const trade of page.trades) {
      expect(worth(trade.got) - worth(trade.gave)).toBeCloseTo(trade.net, 4);
      expect(sum(trade.clubs.map(({ net }) => net))).toBeCloseTo(trade.net, 4);
      if (trade.clubs.length === 1) continue;
      for (const { name, net } of trade.clubs) {
        const between = (assets: typeof trade.got) => assets.filter(({ other }) => other === name);
        expect(worth(between(trade.got)) - worth(between(trade.gave))).toBeCloseTo(net, 4);
      }
    }
  });

  it('calls a trade too early when any club’s value is not in yet, not only its own', () => {
    for (const trade of page.trades) {
      const sides = pages.flatMap((each) => each.trades.filter(({ id }) => id === trade.id));
      expect(trade.early).toBe(sides.some(({ provisional }) => provisional));
      expect([...trade.got, ...trade.gave].some(({ pav }) => pav === null)).toBe(trade.provisional);
    }
  });

  it('explains every chain’s net by what is left, plus picks valued at two dates', () => {
    for (const chain of page.chains) {
      expect(worth(chain.got) - worth(chain.gave) + chain.redated).toBeCloseTo(chain.net, 0);
      for (const { from, to } of chain.links)
        expect(chain.tradeIds.indexOf(from)).toBeLessThan(chain.tradeIds.indexOf(to));
    }
  });

  it('gives each asset one short id', () => {
    const ids = page.trades.flatMap(({ got, gave }) => [...got, ...gave].map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^a\d+$/u.test(id))).toBe(true);
  });
});

it('covers the cases a club page has to survive', () => {
  const trades = pages.flatMap((page) => page.trades);
  expect(trades.some(({ clubs }) => clubs.length > 1)).toBe(true);
  expect(trades.some(({ early, provisional }) => early && !provisional)).toBe(true);
  expect(trades.some(({ projected }) => projected)).toBe(true);
  expect(trades.some(({ got }) => got.some(({ unused }) => unused))).toBe(true);
  const chains = pages.flatMap((page) => page.chains);
  expect(Math.max(...chains.map(({ tradeIds }) => tradeIds.length))).toBeGreaterThan(8);
});
