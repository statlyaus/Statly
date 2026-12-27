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

  it('gives every source number a source to land on', () => {
    const { container } = render(<TradeMethodPage />);
    const cites = screen.getAllByRole('link', { name: /^Source \d$/u });
    expect(cites.length).toBeGreaterThan(5);
    for (const cite of cites)
      expect(container.querySelector(cite.getAttribute('href')!)).not.toBeNull();
  });
});
