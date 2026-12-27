import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TradeMethodPage } from '@/components/aflTradeMethod/TradeMethodPage';

describe('How Statly values trades: the page', () => {
  it('opens on the result of the Dawson trade, marked provisional, with a way to the trade', () => {
    render(<TradeMethodPage />);
    const result = screen.getByRole('figure', { name: 'Adelaide and Sydney, 2021' });
    expect(within(result).getByText('170.5')).toBeInTheDocument();
    expect(within(result).getByText('130.3')).toBeInTheDocument();
    expect(within(result).getByText('Adelaide are ahead by 40.2')).toBeInTheDocument();
    expect(within(result).getByText('Provisional')).toBeInTheDocument();
    expect(within(result).getByRole('link', { name: 'Open this trade' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/afl\/trades\/.+/u)
    );
  });

  it('reads each season of his stint once, played before expected', () => {
    render(<TradeMethodPage />);
    const stint = screen.getByRole('figure', {
      name: /season by season: 103\.5 so far and 67\.0 still expected/u,
    });
    const seasons = within(stint)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(seasons).toHaveLength(12);
    expect(seasons[0]).toBe('2022: 20.9 PAV');
    expect(seasons[4]).toBe('2026: 19.4 PAV');
    expect(seasons[5]).toBe('2027: 13.8 PAV expected');
    expect(seasons[11]).toBe('2033–41: 14.4 PAV expected');
  });

  it('changes every part that works through one season when another is picked', () => {
    render(<TradeMethodPage />);
    const picker = screen.getByRole('group', { name: 'Dawson’s season' });
    expect(within(picker).getByRole('button', { name: '2025' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('heading', { name: 'Where the 23.1 comes from' })).toBeInTheDocument();

    fireEvent.click(within(picker).getByRole('button', { name: '2022' }));
    expect(screen.getByRole('heading', { name: 'Where the 20.9 comes from' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Adelaide’s slice in 2022' })).toBeInTheDocument();
    expect(screen.queryByText(/in 2025/u)).toBeNull();
  });

  it('names both sides of the lead chart and gives its numbers as a table', () => {
    render(<TradeMethodPage />);
    const lead = screen.getByRole('figure', { name: /from trade day to the end of 2026/u });
    const rows = within(lead)
      .getAllByRole('row')
      .map((row) =>
        within(row)
          .queryAllByRole('cell')
          .map((cell) => cell.textContent)
      );
    expect(rows[1]).toEqual(['68.17', '71.65', '−3.48']);
    expect(rows.at(-1)).toEqual(['170.50', '130.32', '40.18']);
  });

  it('tells every reader where the pick was projected and where it was used', () => {
    render(<TradeMethodPage />);
    expect(screen.getByRole('region', { name: 'How the lead moved' })).toHaveTextContent(
      'Projected at 14, it slipped to 18, where Hawthorn took Josh Weddle.'
    );
  });

  it('works through each expected season down to the total', () => {
    render(<TradeMethodPage />);
    const expected = screen.getByRole('region', { name: 'Dawson’s expected 67.0' });
    const seasons = within(expected).getAllByRole('listitem');
    expect(seasons).toHaveLength(7);
    expect(seasons[0]).toHaveTextContent('2027');
    for (const part of ['91.74%', '× 18.24', '× 0.8243', '13.79'])
      expect(within(seasons[0]!).getByText(part)).toBeInTheDocument();
    expect(within(expected).getByText('67.00')).toBeInTheDocument();
  });

  it('gives every source number a source to land on', () => {
    const { container } = render(<TradeMethodPage />);
    const cites = screen.getAllByRole('link', { name: /^Source \d$/u });
    expect(cites.length).toBeGreaterThan(5);
    for (const cite of cites)
      expect(container.querySelector(cite.getAttribute('href')!)).not.toBeNull();
  });
});
