import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TradeTree } from '@/components/aflTradeStory/TradeTree';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/**
 * The trade tree's key (owner, 2026-11-28): one icon per kind of mark the trade draws, each mark
 * tagged so the highlighter can find it, and a pin that a second press or Escape clears.
 */

const trades = aflTradeStorySamples.list().stories.map(({ tradeId }) => tradeId);
const keysOf = (node: Element) => (node.getAttribute('data-key') ?? '').split(' ');

describe('trade tree key', () => {
  it.each(trades)(
    'tags every bar, branch and ring, and mirrors them in the highlighter in %s',
    (tradeId) => {
      const story = aflTradeStorySamples.load(tradeId)!.story;
      const { container, unmount } = render(<TradeTree story={story} />);
      const svg = container.querySelector('.tt-chart svg')!;
      const halo = svg.querySelector('.tt-halo')!;
      const drawn = [...svg.querySelectorAll('[data-key]')].filter((node) => !halo.contains(node));
      // Every lane bar and every ring carries a key.
      for (const rect of svg.querySelectorAll('.tt-lane > rect'))
        expect(rect.getAttribute('data-key')).toBeTruthy();
      for (const ring of svg.querySelectorAll('.tt-lane circle[r="11"]'))
        expect(ring.closest('[data-key]')?.getAttribute('data-key')).toBe('traded');
      // The highlighter holds a copy for each, of the same kind.
      const count = (nodes: Element[], kind: string) =>
        nodes.filter((n) => keysOf(n).includes(kind)).length;
      for (const kind of ['received', 'other', 'away', 'pick', 'traded'])
        expect(count([...halo.querySelectorAll('[data-key]')], kind), kind).toBe(
          count(drawn, kind)
        );
      unmount();
    }
  );

  it.each(trades)('shows an icon only for the kinds of mark %s draws', (tradeId) => {
    const story = aflTradeStorySamples.load(tradeId)!.story;
    const { container, unmount } = render(<TradeTree story={story} />);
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
    expect(container.querySelector('.ttk-says')!.textContent).not.toMatch(/Point at or tap/u);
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

  it('reads each icon with its meaning, and no pressed state or pointing instruction', () => {
    const story = aflTradeStorySamples.load(trades[0]!)!.story;
    const { container } = render(<TradeTree story={story} />);
    const buttons = within(screen.getByRole('group', { name: 'Key' })).getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).not.toHaveAttribute('aria-pressed');
      expect(button).toHaveAccessibleDescription(/\./u);
    }
    expect(container.querySelector('.ttk-says')).toHaveAttribute('aria-hidden', 'true');
  });
});
