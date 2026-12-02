import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TradeLadder } from '@/components/aflTradesHome/TradeLadder';
import type { TradeLadderRow } from '@/components/aflTradeStory/tradesListQuery';

/** The front page's trade ladder: a club's row opens that club's trades for the years picked. */

const row = (name: string, net: number): TradeLadderRow => ({
  clubId: `club:${name}`,
  name,
  slug: name.toLowerCase(),
  net,
  ahead: net > 0 ? 1 : 0,
  behind: net < 0 ? 1 : 0,
  provisional: false,
});

const years = [2023, 2024, 2025].map((year) => ({
  year,
  rows: [row('Geelong', 10), row('Carlton', -10)],
}));

const geelongHref = () =>
  within(screen.getByRole('list', { hidden: true }))
    .getAllByRole('link')
    .find((link) => link.textContent?.includes('Geelong'))!
    .getAttribute('href');

describe('TradeLadder links', () => {
  it('opens every year, one year, or just the years picked', () => {
    render(<TradeLadder years={years} />);
    expect(geelongHref()).toBe('/afl/trades?year=all&club=geelong');
    fireEvent.click(screen.getByRole('button', { name: '2024' }));
    expect(geelongHref()).toBe('/afl/trades?year=2024&club=geelong');
    fireEvent.click(screen.getByRole('button', { name: '2023' }));
    expect(geelongHref()).toBe('/afl/trades?year=2024%2C2023&club=geelong');
  });
});

describe('TradeLadder for screen readers', () => {
  it('reads each row as words: the full club name and the wins and losses', () => {
    render(<TradeLadder years={years} />);
    const geelong = screen.getByRole('link', { name: /Geelong/u });
    expect(geelong).toHaveAccessibleName(/won 3, lost 0 so far/u);
    // The phone's short name and the dashed score are shown but not read.
    expect(geelong).not.toHaveAccessibleName(/GEE|3–0/u);
    expect(within(geelong).getByText('GEE')).toHaveAttribute('aria-hidden', 'true');
  });

  it('names the columns in words and says the new order', () => {
    const { container } = render(<TradeLadder years={years} />);
    const status = container.querySelector('[aria-live="polite"]');
    expect(status).toHaveTextContent('Trades from every year, by PAV net, highest first.');
    // Each button's name starts with the words it shows, for speech control (WCAG 2.5.3).
    fireEvent.click(
      screen.getByRole('button', { name: 'W L so far, wins and losses, sort by this' })
    );
    expect(status).toHaveTextContent(
      'Trades from every year, by wins and losses so far, highest first.'
    );
    expect(
      screen.getByRole('button', { name: 'W L so far, wins and losses, sorted highest first' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PAV net, sort by this' })).toBeInTheDocument();
  });
});
