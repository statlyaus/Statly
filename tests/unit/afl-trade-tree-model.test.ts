import { describe, expect, it } from 'vitest';

import { createAflTradeStoryBundleSource } from '@/server/aflTradeIntelligence/development/tradeStoryBundle';
import { laneLabel, pavScale, tradeTree } from '@/components/aflTradeStory/tradeTreeModel';
import { bidPickText, pathText, playerText } from '@/components/aflTradeStory/tradeTreeText';

import { sampleTradeStoryBundle } from '../fixtures/aflTradeStorySampleBundle';

describe('trade tree', () => {
  const source = createAflTradeStoryBundleSource(sampleTradeStoryBundle());
  const stories = source.list().stories;

  it('names a pick by whose it was', () => {
    expect(laneLabel('2024 pick 11 (Collingwood)')).toBe('Collingwood’s 2024 pick 11');
    expect(laneLabel('Shai Bolton')).toBe('Shai Bolton');
    // A club name ending in s takes the apostrophe alone (owner, 2026-11-28).
    expect(laneLabel('2020 round 3 (Brisbane Lions)')).toBe('Brisbane Lions’ 2020 round 3');
    expect(laneLabel('2024 pick 13 (Western Bulldogs)')).toBe('Western Bulldogs’ 2024 pick 13');
  });

  it('gives every asset of the trade one lane, under the club that received it', () => {
    for (const summary of stories) {
      const { story } = source.load(summary.tradeId)!;
      const tree = tradeTree(story);
      const lanes = tree.groups.flatMap(({ lanes }) => lanes);
      expect(lanes).toHaveLength(story.lineage.assets.length);
      for (const group of tree.groups)
        for (const lane of group.lanes) expect(lane.receiverId).toBe(group.clubId);
    }
  });

  it('keeps time in order and totals what each club kept and lost', () => {
    for (const summary of stories) {
      const { story } = source.load(summary.tradeId)!;
      const tree = tradeTree(story);
      const order = tree.columns.map(({ kind, season }) => season * 3 + (kind === 'draft' ? 2 : 0));
      expect(order).toEqual([...order].sort((left, right) => left - right));
      for (const group of tree.groups) {
        const total = group.lanes.reduce((sum, { value }) => sum + (value ?? 0), 0);
        expect(group.kept + group.elsewhere).toBeCloseTo(total, 6);
      }
    }
  });

  it('rounds the largest value up to a clean scale with one or two gridlines', () => {
    expect(pavScale(57.1)).toEqual({ top: 60, ticks: [20, 40] });
    expect(pavScale(96.2)).toEqual({ top: 100, ticks: [50] });
    expect(pavScale(62.5)).toEqual({ top: 80, ticks: [40] });
    expect(pavScale(141)).toEqual({ top: 150, ticks: [50, 100] });
    expect(pavScale(30)).toEqual({ top: 30, ticks: [10, 20] });
    // All zero or missing: still a scale, so every track draws.
    expect(pavScale(0)).toEqual({ top: 1, ticks: [0.5] });
  });

  it('gives every club of a trade the one scale, from the largest value in the whole trade', () => {
    for (const summary of stories) {
      const { story } = source.load(summary.tradeId)!;
      const tree = tradeTree(story);
      const values = tree.groups.flatMap(({ lanes }) => lanes.map(({ value }) => value ?? 0));
      expect(tree.scale).toEqual(pavScale(Math.max(1, ...values)));
      for (const value of values) expect(value).toBeLessThanOrEqual(tree.scale.top);
    }
  });

  it("plays the margin as the upper club's net on the trade, ending on the page's net", () => {
    let checked = 0;
    for (const summary of stories) {
      const { story } = source.load(summary.tradeId)!;
      const tree = tradeTree(story);
      if (tree.groups.length !== 2 || story.trade.clubs.length !== 2) {
        expect(tree.margin).toBeNull();
        continue;
      }
      const margin = tree.margin!;
      const [upper, lower] = tree.groups;
      expect([margin.upper, margin.lower]).toEqual([upper!.clubName, lower!.clubName]);
      const net = story.nets.tradeAlone.find(({ clubId }) => clubId === upper!.clubId)!;
      expect(margin.points.at(-1)!.value).toBe(net.net);
      expect(margin.points).toHaveLength(net.line.length);
      // One point per checkpoint, oldest first, each named.
      const labels = margin.points.map(({ label }) => label);
      expect(new Set(labels).size).toBe(labels.length);
      for (const label of labels) expect(label).toMatch(/^(Trade|Draft|End of) \d{4}$/u);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('trade tree bid lanes', () => {
  const source = createAflTradeStoryBundleSource(sampleTradeStoryBundle());

  /** A sample story with its first drafted pick turned into a 66% share of a matched bid. */
  function bidStory() {
    for (const summary of source.list().stories) {
      const { story } = source.load(summary.tradeId)!;
      const at = story.lineage.assets.findIndex(
        ({ outcome, line }) => outcome.kind === 'player' && line[0]?.state === 'pick'
      );
      if (at === -1) continue;
      const asset = story.lineage.assets[at]!;
      if (asset.outcome.kind !== 'player') continue;
      const spent = {
        ...asset,
        outcome: { ...asset.outcome, kind: 'bid_share' as const, share: 0.658 },
      };
      const assets = story.lineage.assets.map((one, index) => (index === at ? spent : one));
      return { story: { ...story, lineage: { ...story.lineage, assets } }, spent };
    }
    throw new Error('The sample bundle has no drafted pick.');
  }

  it('marks a pick spent on a bid as a share with its basis, not as drafting the player', () => {
    const { story, spent } = bidStory();
    const bidMatches = [
      { match: { basis: 'academy', spentPicks: [{ pickId: spent.assetId }] } },
    ] as unknown as Parameters<typeof tradeTree>[1];
    const lane = tradeTree(story, bidMatches)
      .groups.flatMap(({ lanes }) => lanes)
      .find(({ asset }) => asset.transferId === spent.transferId)!;
    expect(lane.drafted).toBeNull();
    expect(lane.bid).toMatchObject({ share: 0.658, basis: 'academy' });
    expect(playerText(lane)).toBe(`66% of ${spent.outcome.playerName}`);
    expect(bidPickText(lane)).toBe('academy pick');
    expect(pathText(lane)).toContain('matched academy bid');
  });

  it('finds the basis by nominee when the spent pick carries another id', () => {
    const { story, spent } = bidStory();
    const bidMatches = [
      {
        match: {
          basis: 'father_son',
          spentPicks: [{ pickId: 'draft-pick:another-id' }],
          nominee: { playerId: spent.outcome.playerId },
        },
      },
    ] as unknown as Parameters<typeof tradeTree>[1];
    const lane = tradeTree(story, bidMatches)
      .groups.flatMap(({ lanes }) => lanes)
      .find(({ asset }) => asset.transferId === spent.transferId)!;
    expect(lane.bid?.basis).toBe('father_son');
    expect(bidPickText(lane)).toBe('father-son pick');
  });

  it('still shows the share when the bid behind it is not known', () => {
    const { story, spent } = bidStory();
    const lane = tradeTree(story)
      .groups.flatMap(({ lanes }) => lanes)
      .find(({ asset }) => asset.transferId === spent.transferId)!;
    expect(lane.bid).toMatchObject({ share: 0.658, basis: null });
    expect(bidPickText(lane)).toBeNull();
    expect(pathText(lane)).toContain('matched bid');
  });
});
