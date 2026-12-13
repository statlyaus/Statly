import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DAWSON_SEASONS } from '@/components/aflTradeMethod/dawsonExample';
import { Meet } from '@/components/aflTradeMethod/ExplainerIntroVisuals';
import { Scale, Stint, ValueLine } from '@/components/aflTradeMethod/ExplainerOutcomeVisuals';
import { StepVisual } from '@/components/aflTradeMethod/ExplainerVisuals';
import type { Step } from '@/components/aflTradeMethod/explainerSteps';

/** The text a reader hears: aria-hidden parts left out, elements separated by a space. */
function textOf(element: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '');
    else if (node instanceof Element && node.getAttribute('aria-hidden') !== 'true')
      node.childNodes.forEach(walk);
  };
  walk(element);
  return parts.join(' ').replace(/\s+/gu, ' ').trim();
}

describe('method page charts: what a reader hears and sees', () => {
  it('titles the season bars and reads each season before its value', () => {
    for (const Visual of [Stint, Meet]) {
      const { unmount } = render(<Visual />);
      const chart = screen.getByRole('figure', { name: 'His PAV for Adelaide, each season' });
      const seasons = within(chart)
        .getAllByRole('listitem')
        .map((item) => item.textContent);
      expect(seasons[0]).toBe('2022: 20.94 PAV');
      expect(seasons).toHaveLength(5);
      // The drawn bars repeat the list, so screen readers skip them.
      expect(textOf(chart)).not.toMatch(/\d{4} \d/u);
      unmount();
    }
  });

  it('lists the value line’s produced and expected parts in a table', () => {
    const { container } = render(<ValueLine />);
    const bars = container.querySelector('[data-value-line-bars]')!;
    expect(bars).toHaveAttribute('aria-hidden', 'true');
    const table = screen.getByRole('table', {
      name: 'Dawson’s value line at Adelaide, end of each season',
      hidden: true,
    });
    const rows = within(table)
      .getAllByRole('row', { hidden: true })
      .map((row) => [...row.querySelectorAll('th, td')].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ['Season', 'Produced', 'Expected', 'Total'],
      ['2022', '20.9', '75.5', '96.4'],
      ['2023', '42.4', '77.9', '120.3'],
      ['2024', '61.0', '74.6', '135.6'],
      ['2025', '84.1', '73.9', '158.0'],
      ['2026', '103.5', '67.0', '170.5'],
    ]);
    expect(table.closest('details')).not.toBeNull();
    expect(within(table.closest('details')!).getByText('Show the values')).toBeInTheDocument();
  });

  it('keys the season bar’s three parts with their values', () => {
    const d = DAWSON_SEASONS[0]!;
    render(<StepVisual step={{ id: 'season' } as Step} season={d} />);
    const key = screen.getByText(`His ${d.season} PAV by part`).parentElement!;
    expect(textOf(key)).toMatch(
      /^His \d{4} PAV by part Attack [\d.]+ Midfield [\d.]+ Defence [\d.]+$/u
    );
  });
});

describe('method page rating scale', () => {
  const drawn = (value: number) => {
    const { container, unmount } = render(<Scale value={value} fill="bg-primary" />);
    const ends = [...container.querySelectorAll('[data-scale-end]')].map(
      ({ textContent }) => textContent
    );
    const left = (container.querySelector('[data-scale-dot]') as HTMLElement).style.left;
    unmount();
    return { ends, left };
  };

  it('runs from 0.75 to 1.25, with a rating placed where it falls', () => {
    expect(drawn(1.1)).toEqual({ ends: ['0.75', '1.25'], left: '70%' });
  });

  it('widens to take in a rating past either end, never pinning it at the edge', () => {
    expect(drawn(1.4)).toEqual({ ends: ['0.60', '1.40'], left: '100%' });
    expect(drawn(0.68).ends).toEqual(['0.65', '1.35']);
  });
});
