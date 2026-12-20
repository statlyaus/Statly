import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { FeaturedTradeCircle } from '@/components/aflTradesHome/featuredTrades';
import { FeaturedTradesStrip } from '@/components/aflTradesHome/FeaturedTradesStrip';

const TRADES: readonly FeaturedTradeCircle[] = [
  {
    tradeId: 'trade-2019',
    year: 2019,
    href: '/afl/trades/trade-2019',
    label: 'Lachie Neale',
    toClub: 'Brisbane Lions',
    fromClub: 'Fremantle',
    net: 78.2,
    curve: [0, 30, 78.2],
  },
  {
    tradeId: 'trade-2021',
    year: 2021,
    href: '/afl/trades/trade-2021',
    label: 'Jeremy Cameron',
    toClub: 'Geelong',
    fromClub: 'GWS',
    net: 64.9,
    curve: [0, 28, 64.9],
  },
  {
    tradeId: 'trade-2023',
    year: 2023,
    href: '/afl/trades/trade-2023',
    label: 'Jason Horne-Francis',
    toClub: 'Port Adelaide',
    fromClub: 'North Melbourne',
    net: 44.3,
    curve: [0, 22, 44.3],
  },
  {
    tradeId: 'trade-2024',
    year: 2024,
    href: '/afl/trades/trade-2024',
    label: 'Brodie Grundy',
    toClub: 'Sydney',
    fromClub: 'Melbourne',
    net: 26.5,
    curve: [0, 26.5],
  },
];

describe('FeaturedTradesStrip', () => {
  it('renders a compact circle link for each promoted trade plus a link to every trade', () => {
    render(<FeaturedTradesStrip trades={TRADES} titleClassName="text-5xl" />);

    const section = screen.getByRole('region', { name: 'Trades worth a look' });
    expect(section).toHaveAttribute('data-illustration');
    expect(within(section).getByRole('link', { name: 'See every trade' })).toHaveAttribute(
      'href',
      '/afl/trades?year=all'
    );
    expect(within(section).getByRole('link', { name: 'How trades are valued' })).toHaveAttribute(
      'href',
      '/afl/trades/method'
    );

    const list = within(section).getByRole('list');
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(4);
    expect(links[0]).toHaveAttribute('href', '/afl/trades/trade-2019');
    expect(links[0]).toHaveAccessibleName(/2019.*Lachie Neale.*Brisbane Lions.*\+78\.2 PAV/u);
    expect(links[3]).toHaveAttribute('href', '/afl/trades/trade-2024');
    expect(links[3]).toHaveAccessibleName(/2024.*Brodie Grundy.*Sydney.*\+26\.5 PAV/u);
  });

  it('keeps decorative circle artwork hidden from screen readers and uses full club names', () => {
    render(<FeaturedTradesStrip trades={TRADES.slice(0, 1)} titleClassName="text-5xl" />);

    const link = screen.getByRole('link', { name: /Lachie Neale/u });
    const circle = link.querySelector('[data-trade-circle]');
    expect(circle).toHaveAttribute('aria-hidden', 'true');
    expect(within(link).getByText('BRI')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders nothing when no trades are supplied', () => {
    const { container } = render(<FeaturedTradesStrip trades={[]} titleClassName="text-5xl" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('does not let storyCollage.css leak an unscoped .tape rule over badgeStyles', () => {
    const collageCss = readFileSync(
      join(process.cwd(), 'src/components/aflStories/storyCollage.css'),
      'utf8'
    );
    expect(collageCss).not.toMatch(/(^|\n)\.tape\s*\{/u);
  });
});
