import { describe, expect, it } from 'vitest';

import type { TreeLane } from '@/components/aflTradeStory/tradeTreeModel';
import { pathText } from '@/components/aflTradeStory/tradeTreeText';
import { tradeTree } from '@/components/aflTradeStory/tradeTreeModel';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/** The trade tree's words for a lane: an onward trade says when it happened, not only where to. */

const lane = (clubNames: string[], years: number[]) =>
  ({
    via: null,
    onward: { beforeColumn: 0, clubNames, years },
    drafted: null,
    endReason: null,
  }) as unknown as TreeLane;

describe('trade tree path text', () => {
  it('gives an onward trade its year', () => {
    expect(pathText(lane(['Carlton'], [2021]))).toBe('traded to Carlton in 2021');
  });

  it('gives the year once when every onward trade was in the same year', () => {
    expect(pathText(lane(['Carlton', 'Sydney'], [2021, 2021]))).toBe(
      'traded to Carlton, then Sydney in 2021'
    );
  });

  it('gives each onward trade its own year when they differ', () => {
    expect(pathText(lane(['Carlton', 'Sydney'], [2021, 2023]))).toBe(
      'traded to Carlton in 2021, then Sydney in 2023'
    );
  });

  it('takes each onward year from the trade that moved it', () => {
    for (const { tradeId } of aflTradeStorySamples.list().stories) {
      const story = aflTradeStorySamples.load(tradeId)!.story;
      for (const { asset, onward } of tradeTree(story).groups.flatMap(({ lanes }) => lanes)) {
        if (!onward) continue;
        const after = asset.hops.filter(({ relation }) => relation === 'after');
        expect(onward.years).toEqual(after.map(({ year }) => year));
      }
    }
  });
});
