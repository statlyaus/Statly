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
