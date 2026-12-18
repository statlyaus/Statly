import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
}));

import { PublicSiteShell } from '@/components/navigation/PublicSiteShell';

describe('PublicSiteShell footer', () => {
  it('renders Explore, Method, and Legal navigation groups with site summary and attribution', () => {
    render(
      <PublicSiteShell>
        <p>Page body</p>
      </PublicSiteShell>
    );

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Statly home' })).toHaveAttribute('href', '/');
    expect(
      within(footer).getByText(/Every AFL trade since 2019, valued by what the players/u)
    ).toBeInTheDocument();
    expect(within(footer).getByText('Values use realised first-stint PAV.')).toBeInTheDocument();
    expect(within(footer).getByText('AFL trade outcomes, 2019 to present')).toBeInTheDocument();

    const explore = within(footer).getByRole('navigation', { name: 'Explore' });
    expect(
      within(explore)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Home', 'Every trade', 'General managers', 'The Jeremy Cameron story', 'Tipping']);
    expect(within(explore).getByRole('link', { name: 'Tipping' })).toHaveAttribute(
      'href',
      'https://tipping.statly.com.au'
    );
    expect(within(explore).getByRole('link', { name: 'Every trade' })).toHaveAttribute(
      'href',
      '/afl/trades'
    );
    expect(within(explore).getByRole('link', { name: 'General managers' })).toHaveAttribute(
      'href',
      '/afl/trades/general-managers'
    );
    expect(within(explore).getByRole('link', { name: 'The Jeremy Cameron story' })).toHaveAttribute(
      'href',
      '/afl/stories/jeremy-cameron'
    );

    const method = within(footer).getByRole('navigation', { name: 'Method' });
    expect(within(method).getByRole('link', { name: 'How trades are valued' })).toHaveAttribute(
      'href',
      '/afl/trades/method'
    );
    expect(within(method).getByRole('link', { name: 'Biggest wins' })).toHaveAttribute(
      'href',
      '/afl/trades?year=all&sort=biggest'
    );
    expect(within(method).getByRole('link', { name: 'Latest trades' })).toHaveAttribute(
      'href',
      '/afl/trades?year=all'
    );

    const legal = within(footer).getByRole('navigation', { name: 'Legal' });
    expect(
      within(legal)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual(['/privacy', '/terms', '/data-deletion']);
  });
});
