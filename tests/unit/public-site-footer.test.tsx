import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
}));

import { PublicSiteShell } from '@/components/navigation/PublicSiteShell';

describe('PublicSiteShell footer', () => {
  it('renders Products, AFL Trades, and Legal navigation groups with site summary and attribution', () => {
    render(
      <PublicSiteShell>
        <p>Page body</p>
      </PublicSiteShell>
    );

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getAllByRole('link', { name: 'Statly home' })[0]).toHaveAttribute(
      'href',
      '/'
    );
    expect(
      within(footer).getByText(/AFL trade valuations, category head-to-head fantasy/u)
    ).toBeInTheDocument();
    expect(
      within(footer).getByText('Trade values use realised first-stint PAV.')
    ).toBeInTheDocument();
    expect(within(footer).getByText('AFL Trades · Fantasy · Tipping')).toBeInTheDocument();

    const products = within(footer).getByRole('navigation', { name: 'Products' });
    expect(
      within(products)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      ['Statly home', '/'],
      ['AFL Trades', '/afl'],
      ['Statly Fantasy', 'https://fantasy.statly.com.au'],
      ['Statly Tipping', 'https://tipping.statly.com.au'],
      ['AFL fixture', '/fixture'],
    ]);

    const trades = within(footer).getByRole('navigation', { name: 'AFL Trades' });
    expect(
      within(trades)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      ['Every trade', '/afl/trades'],
      ['General managers', '/afl/trades/general-managers'],
      ['The Jeremy Cameron story', '/afl/stories/jeremy-cameron'],
      ['How trades are valued', '/afl/trades/method'],
    ]);

    const legal = within(footer).getByRole('navigation', { name: 'Legal' });
    expect(
      within(legal)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual(['/privacy', '/terms', '/data-deletion']);
  });

  it('renders an optional topStrip before the cobalt primary header', () => {
    render(
      <PublicSiteShell topStrip={<section aria-label="AFL fixture and scores">Games</section>}>
        <p>Page body</p>
      </PublicSiteShell>
    );

    const strip = screen.getByRole('region', { name: 'AFL fixture and scores' });
    const header = screen.getByRole('banner');
    expect(header).toHaveClass('ground-cobalt');
    expect(strip.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
