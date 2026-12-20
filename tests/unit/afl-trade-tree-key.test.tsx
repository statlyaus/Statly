import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TradeTree } from '@/components/aflTradeStory/TradeTree';
import { TradeTreeKey } from '@/components/aflTradeStory/TradeTreeKey';
import { LaneBars } from '@/components/aflTradeStory/TradeTreeLayers';
import { tradeTree } from '@/components/aflTradeStory/tradeTreeModel';
import { TradeTreePhone } from '@/components/aflTradeStory/TradeTreePhone';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import type { AflTradePageBidMatch } from '@/server/aflTradeIntelligence/valuation/realizedTradePageContracts';
import type { AflTradeStory } from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

/**
 * The trade tree's key (owner, 2026-11-28): one icon per kind of mark the trade draws, each mark
 * tagged so the highlighter can find it, and a pin that a second press or Escape clears.
 */

const trades = aflTradeStorySamples.list().stories.map(({ tradeId }) => tradeId);
/** The marks drawn as a ring: an onward trade, or a bid by why its club could match. */
const RINGS = ['traded', 'academy', 'father_son', 'next_generation_academy'];

/** The sample's matched bids, with every pick spent on one read as an academy bid. */
const academyBids = (story: AflTradeStory) =>
  [
    {
      match: {
        basis: 'academy',
        spentPicks: story.lineage.assets
          .filter(({ outcome }) => outcome.kind === 'bid_share')
          .map(({ assetId }) => ({ pickId: assetId })),
      },
    },
  ] as unknown as readonly AflTradePageBidMatch[];

const keysOf = (node: Element) => (node.getAttribute('data-key') ?? '').split(' ');

describe('trade tree key', () => {
  it.each(trades)(
    'tags every bar, branch and ring, and mirrors them in the highlighter in %s',
    (tradeId) => {
      const story = aflTradeStorySamples.load(tradeId)!.story;
      const { container, unmount } = render(
        <TradeTree story={story} bidMatches={academyBids(story)} />
      );
      const svg = container.querySelector('.tt-chart svg')!;
      const halo = svg.querySelector('.tt-halo')!;
      const drawn = [...svg.querySelectorAll('[data-key]')].filter((node) => !halo.contains(node));
      // Every lane bar and every ring carries a key.
      for (const rect of svg.querySelectorAll('.tt-lane > rect'))
        expect(rect.getAttribute('data-key')).toBeTruthy();
      for (const ring of svg.querySelectorAll('.tt-lane circle[r="11"]'))
        expect(RINGS).toContain(ring.closest('[data-key]')?.getAttribute('data-key'));
      // The highlighter holds a copy for each, of the same kind.
      const count = (nodes: Element[], kind: string) =>
        nodes.filter((n) => keysOf(n).includes(kind)).length;
      for (const kind of ['received', 'other', 'away', 'pick', ...RINGS])
        expect(count([...halo.querySelectorAll('[data-key]')], kind), kind).toBe(
          count(drawn, kind)
        );
      unmount();
    }
  );

  it.each(trades)('shows an icon only for the kinds of mark %s draws', (tradeId) => {
    const story = aflTradeStorySamples.load(tradeId)!.story;
    const { container, unmount } = render(
      <TradeTree story={story} bidMatches={academyBids(story)} />
    );
    const svg = container.querySelector('.tt-chart svg')!;
    const drawn = new Set(
      [...svg.querySelectorAll('.tt-halo [data-key]')].flatMap(keysOf).filter((k) => k !== 'bar')
    );
    expect(container.querySelectorAll('.ttk-btn')).toHaveLength(drawn.size);
    unmount();
  });

  it('pins a kind on press and clears it on a second press or Escape', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    const { container } = render(<TradeTree story={story} />);
    const key = container.querySelector('.ttk')!;
    const first = container.querySelector<HTMLButtonElement>('.ttk-btn')!;
    fireEvent.click(first);
    expect(key.getAttribute('data-active')).toBeTruthy();
    expect(container.querySelector('.ttk-says')!.textContent).not.toMatch(/thicker lane/u);
    fireEvent.click(first);
    expect(key.getAttribute('data-active')).toBeNull();
    fireEvent.click(first);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(key.getAttribute('data-active')).toBeNull();
  });

  it('names each icon in words on screen, and reads it by that name', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    const { container } = render(<TradeTree story={story} />);
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('.ttk-btn')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      const word = button.querySelector('.ttk-name');
      expect(word?.textContent).toBeTruthy();
      expect(word?.closest('.sr-only, [hidden]')).toBeNull();
      expect(button).toHaveAccessibleName(word!.textContent!);
    }
  });

  it('marks the kind in use under its own icon', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    const { container } = render(<TradeTree story={story} />);
    const [first, second] = container.querySelectorAll<HTMLButtonElement>('.ttk-btn');
    fireEvent.click(first!);
    expect(first).toHaveAttribute('data-on');
    expect(second).not.toHaveAttribute('data-on');
  });

  it('reads each icon with its meaning and unpressed state, with no pointing instruction', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    const { container } = render(<TradeTree story={story} />);
    const buttons = within(screen.getByRole('group', { name: 'Key' })).getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).toHaveAttribute('aria-pressed', 'false');
      expect(button).toHaveAccessibleDescription(/\./u);
    }
    expect(container.querySelector('.ttk-says')).toHaveAttribute('aria-hidden', 'true');
  });

  it('teaches at rest that a thicker lane means more PAV', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    const { container } = render(<TradeTree story={story} />);
    expect(container.querySelector('.ttk-says')!.textContent).toBe(
      'A thicker lane means more PAV.'
    );
  });

  it('says what each mark means, not how it looks', () => {
    render(<TradeTreeKey kinds={['received', 'other', 'away', 'pick', 'traded']} />);
    const buttons = within(screen.getByRole('group', { name: 'Key' })).getAllByRole('button');
    expect(buttons).toHaveLength(5);
    for (const button of buttons)
      expect(button).not.toHaveAccessibleDescription(
        /\b(solid|grey|gray|ink|hatched|outline|ring)\b/iu
      );
  });

  it('never says a trade on is named under the lane, which the tablet and preview charts leave out', () => {
    render(<TradeTreeKey kinds={['traded']} />);
    const [button] = within(screen.getByRole('group', { name: 'Key' })).getAllByRole('button');
    expect(button).not.toHaveAccessibleDescription(/under the lane/iu);
  });
});

/** Tone alone told "other club" from "received" apart (2.45:1); an ink edge is its second channel. */
describe('other club marks', () => {
  const story = aflTradeStorySamples.load(trades[0]!)!.story;
  const tree = tradeTree(story);
  const other = () => () => 'other' as const;
  const bars = (svg: Element) =>
    [...svg.querySelectorAll('rect')].filter((rect) => rect.getAttribute('height') !== '4');

  it('draws an other-club bar grey with an ink edge on the chart', () => {
    const lane = tree.groups[0]!.lanes.find(({ spans }) => spans.some(({ pick }) => !pick))!;
    const { container } = render(
      <svg>
        <LaneBars
          lane={lane}
          y={100}
          w={3}
          colX={(at) => 300 + at * 50}
          stop={800}
          heldBy={other()}
          hatch="h"
        />
      </svg>
    );
    const drawn = [...container.querySelectorAll('rect[data-key="other bar"]')];
    expect(drawn.length).toBeGreaterThan(0);
    for (const rect of drawn) {
      expect(rect.getAttribute('fill')).toBe('var(--border)');
      expect(rect.getAttribute('stroke')).toBe('var(--foreground)');
      // A thin lane's edged bar keeps room for its grey core between the two ink edges.
      expect(Number(rect.getAttribute('height'))).toBeGreaterThanOrEqual(7);
    }
  });

  it('draws an other-club bar the same way on a phone', () => {
    const { container } = render(<TradeTreePhone tree={tree} heldBy={other} hatch="h" />);
    const drawn = bars(container.querySelector('svg.tt-phone')!).filter(
      (rect) =>
        !rect.closest('.tt-halo, pattern') &&
        !['none', 'var(--card)'].includes(rect.getAttribute('fill') ?? 'none')
    );
    expect(drawn.length).toBeGreaterThan(0);
    for (const rect of drawn) {
      expect(rect.getAttribute('fill')).toBe('var(--border)');
      expect(rect.getAttribute('stroke')).toBe('var(--foreground)');
      expect(Number(rect.getAttribute('height'))).toBeGreaterThanOrEqual(6);
    }
  });

  it('draws the key icon to match', () => {
    const { container } = render(<TradeTreeKey kinds={['other']} />);
    const rect = container.querySelector('.ttk-btn svg rect')!;
    expect(rect.getAttribute('fill')).toBe('var(--border)');
    expect(rect.getAttribute('stroke')).toBe('var(--foreground)');
  });
});
