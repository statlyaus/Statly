import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TradeTree } from '@/components/aflTradeStory/TradeTree';
import { formatPav } from '@/components/aflTradeStory/tradePageModel';
import { tradeTree, type TreeLane } from '@/components/aflTradeStory/tradeTreeModel';
import { laneNote } from '@/components/aflTradeStory/TradeTreePhone';
import { playerText } from '@/components/aflTradeStory/tradeTreeText';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/**
 * The trade tree on a phone (owner, 2026-11-28: "a similar graphic to the desktop"): the same tree
 * redrawn 303 units wide, a heading per club over its lanes, the player on each lane, the pick and
 * its path in a note under it, and the PAV in one column at the right. The list stays as the
 * screen-reader text.
 */

const trades = aflTradeStorySamples.list().stories.map(({ tradeId }) => tradeId);
const texts = (svg: Element) => [...svg.querySelectorAll('text')].map((n) => n.textContent ?? '');

describe('trade tree on a phone', () => {
  it.each(trades)('draws every lane, its player and its PAV in %s', (tradeId) => {
    const story = aflTradeStorySamples.load(tradeId)!.story;
    const { groups } = tradeTree(story);
    for (const compact of [false, true]) {
      const { container, unmount } = render(<TradeTree story={story} compact={compact} />);
      const svg = container.querySelector('svg.tt-phone')!;
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('viewBox')).toMatch(/^0 0 303 /u);
      const drawn = texts(svg);
      const lanes = groups.flatMap(({ lanes: of }) => of);
      // One PAV per lane, top to bottom, in the list's order.
      const numbers = [...svg.querySelectorAll('text.tt-svg-num')].map((n) => n.textContent);
      expect(numbers).toEqual(
        lanes.map(({ value }) => (value === null ? 'not in yet' : formatPav(value)))
      );
      for (const lane of lanes) {
        // A pick spent on a bid reads as its share: "66% of Reef McInnes".
        const name = playerText(lane) ?? lane.label;
        expect(drawn.some((text) => text.startsWith(name))).toBe(true);
        // The pick it came from leads the note under a player's lane.
        if (lane.player && lane.player.name !== lane.label)
          expect(drawn.some((text) => text.startsWith(lane.label.slice(0, 12)))).toBe(true);
      }
      // A heading per club.
      expect(drawn.filter((text) => text.endsWith(' received'))).toHaveLength(groups.length);
      unmount();
    }
  });

  it('draws a trade that has no season or draft since it yet', () => {
    // Live 2026 trades of future picks and players had no columns, and reading the first one crashed
    // the whole page ("This page could not load").
    const sample = aflTradeStorySamples.load(trades[0]!)!.story;
    const story = {
      ...sample,
      lineage: {
        ...sample.lineage,
        assets: sample.lineage.assets.map((asset) => ({
          ...asset,
          line: asset.line.filter(({ checkpoint }) => checkpoint.kind === 'trade'),
        })),
      },
    };
    expect(tradeTree(story).columns).toEqual([]);
    for (const compact of [false, true]) {
      const { container, unmount } = render(<TradeTree story={story} compact={compact} />);
      const drawn = texts(container.querySelector('svg.tt-phone')!);
      expect(drawn.some((text) => /^\d{4}( draft)?$/u.test(text))).toBe(false);
      unmount();
    }
  });

  it('keeps the list for screen readers', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    render(<TradeTree story={story} />);
    expect(
      screen.getByRole('list', { name: 'Every pick and player, and what it became' })
    ).toBeInTheDocument();
  });
});

describe('the note under a phone lane', () => {
  /** An away player whose name and club are too long for one line over the lane. */
  const away = (name: string, clubName: string, onward: string[] | null) =>
    ({
      label: '2021 pick 1',
      via: null,
      onward: onward ? { beforeColumn: 0, clubNames: onward, years: onward.map(() => 2021) } : null,
      drafted: { column: 0, selection: 1 },
      endReason: 'closed',
      player: { name, clubName, away: true },
    }) as unknown as TreeLane;

  it('names the club when it will not fit after the name', () => {
    expect(laneNote(away('Alexander Ugle-Hagan', 'Western Bulldogs', null))).toBe(
      'at Western Bulldogs · 2021 pick 1 · drafted at 1 · stint ended'
    );
  });

  it('leaves the club out when the path already says it was traded there', () => {
    expect(laneNote(away('Alexander Ugle-Hagan', 'Western Bulldogs', ['Western Bulldogs']))).toBe(
      '2021 pick 1 · traded to Western Bulldogs in 2021 · drafted at 1 · stint ended'
    );
  });

  it('does not take Port Adelaide in the path for Adelaide', () => {
    expect(laneNote(away('Alexander Wanganeen-Milera', 'Adelaide', ['Port Adelaide']))).toMatch(
      /^at Adelaide · /u
    );
  });
});
