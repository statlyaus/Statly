import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { leaderOf, marginText } from '@/components/aflTradeStory/marginMotion';
import { TradeTree } from '@/components/aflTradeStory/TradeTree';
import { tradeTree } from '@/components/aflTradeStory/tradeTreeModel';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/**
 * The margin rail (owner, 2026-11-28): drawn by the server at today's margin, the trade's own net,
 * beside the full tree of a two-club trade and as a strip above the phone list; never on the trade
 * list's compact preview.
 */

const trades = aflTradeStorySamples.list().stories.map(({ tradeId }) => tradeId);

describe('trade tree margin rail', () => {
  it.each(trades)('draws the rail and the strip at the trade net for %s', (tradeId) => {
    const story = aflTradeStorySamples.load(tradeId)!.story;
    const margin = tradeTree(story).margin;
    const { container, unmount } = render(<TradeTree story={story} />);
    const rail = container.querySelector('.tt-rail svg');
    const strip = container.querySelector('svg.tt-strip');
    if (!margin) {
      expect(rail).toBeNull();
      expect(strip).toBeNull();
      unmount();
      return;
    }
    const last = margin.points.at(-1)!;
    // The net as the page writes it, "*" while a leg is not in yet.
    const today = marginText(last.value, last.pendingCount);
    expect(rail!.querySelector('.tt-svg-num')!.textContent).toBe(today);
    expect(strip!.querySelector('.tt-svg-num')!.textContent).toBe(today);
    expect(container.querySelector('.tt')).toHaveClass('tt-wide');
    // Rail and tree share their height, so their rows line up.
    const height = (svg: Element) => svg.getAttribute('viewBox')!.split(' ')[3];
    expect(height(rail!)).toBe(height(container.querySelector('.tt-chart-tree')!));
    unmount();
  });

  it('gives the compact preview the strip below the graph, never the side rail', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    const { container } = render(<TradeTree story={story} compact />);
    expect(container.querySelector('.tt-rail')).toBeNull();
    expect(container.querySelector('.tt')).not.toHaveClass('tt-wide');
    if (tradeTree(story).margin) {
      const strip = container.querySelector('.tt-strip-wide')!;
      // After the chart, before the phone list's scale.
      expect(container.querySelector('.tt-chart')!.compareDocumentPosition(strip)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING
      );
    }
  });

  it.each(trades)('names the club ahead on the strip, as the rail does, for %s', (tradeId) => {
    const story = aflTradeStorySamples.load(tradeId)!.story;
    const margin = tradeTree(story).margin;
    if (!margin) return;
    const last = margin.points.at(-1)!;
    const leader = last.tooEarly
      ? 'Too early to call'
      : leaderOf(last.value, margin.upper, margin.lower);
    const { container, unmount } = render(<TradeTree story={story} />);
    for (const strip of container.querySelectorAll('svg.tt-strip')) {
      const who = strip.querySelector('.tt-strip-who');
      expect(who, strip.getAttribute('class')!).not.toBeNull();
      expect(who!.textContent).toBe(leader ?? '');
    }
    unmount();
  });

  it.each(trades)('names the unit, PAV, on the rail and strip scales in %s', (tradeId) => {
    const story = aflTradeStorySamples.load(tradeId)!.story;
    if (!tradeTree(story).margin) return;
    const { container, unmount } = render(<TradeTree story={story} />);
    const rail = container.querySelector('.tt-rail svg')!;
    expect(rail.querySelector('[data-unit]')!.textContent).toBe('PAV');
    for (const strip of container.querySelectorAll('svg.tt-strip')) {
      const ends = [...strip.querySelectorAll('[data-tick]')].map(({ textContent }) => textContent);
      expect(ends[0], strip.getAttribute('class')!).toMatch(/ PAV$/u);
      expect(ends.at(-1), strip.getAttribute('class')!).toMatch(/ PAV$/u);
    }
    unmount();
  });

  it.each(trades)('reads the margin history to screen readers in %s', (tradeId) => {
    const story = aflTradeStorySamples.load(tradeId)!.story;
    const margin = tradeTree(story).margin;
    const { unmount } = render(<TradeTree story={story} />);
    const list = screen.queryByRole('list', { name: 'Who was ahead on the trade, over time' });
    if (!margin) {
      expect(list).toBeNull();
      unmount();
      return;
    }
    const items = within(list!)
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent);
    expect(items).toHaveLength(margin.points.length);
    margin.points.forEach((point, at) => {
      const leader = leaderOf(point.value, margin.upper, margin.lower);
      expect(items[at]).toContain(point.label);
      if (point.tooEarly) {
        // No club is named while a value is missing (owner, 2026-12-26); its net still shows.
        expect(items[at]).toMatch(/too early to call, .+ net [+−]?\d+\.\d PAV/u);
        expect(items[at]).not.toContain('ahead');
      } else if (leader) {
        expect(items[at]).toContain(`${leader} ahead by ${Math.abs(point.value).toFixed(1)} PAV`);
      } else expect(items[at]).toMatch(/level/u);
      if (point.pendingCount > 0) expect(items[at]).toMatch(/not in yet/u);
    });
    unmount();
  });
});
