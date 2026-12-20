import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const navigation = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => navigation.pathname,
}));

import { PublicNavigation } from '@/components/navigation/PublicNavigation';

/** A tab's name as a screen reader hears it: the label, or the full name behind a phone label. */
const accessibleName = (link: HTMLElement) => link.getAttribute('aria-label') ?? link.textContent;

/** The public tabs: one current tab, the most specific section that holds the page. */
const current = (pathname: string) => {
  navigation.pathname = pathname;
  const { unmount } = render(<PublicNavigation />);
  const links = screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current'));
  const names = links.map(accessibleName);
  unmount();
  return names;
};

describe('PublicNavigation', () => {
  it('links Home, AFL Trades hub, Fantasy and Tipping across the Statly ecosystem', () => {
    navigation.pathname = '/';
    render(<PublicNavigation />);
    expect(screen.getAllByRole('link').map(accessibleName)).toEqual([
      'Home',
      'AFL Trades',
      'Fantasy',
      'Tipping',
    ]);
    expect(screen.getByRole('link', { name: 'AFL Trades' })).toHaveAttribute('href', '/afl');
    expect(screen.getByRole('link', { name: 'Fantasy' })).toHaveAttribute(
      'href',
      'https://fantasy.statly.com.au'
    );
    expect(screen.getByRole('link', { name: 'Tipping' })).toHaveAttribute(
      'href',
      'https://tipping.statly.com.au'
    );
    // Phones show the shorter label, which stays inside the name a screen reader hears.
    expect(screen.getByRole('link', { name: 'AFL Trades' })).toHaveTextContent('Trades');
  });

  it('marks AFL Trades current across the AFL Trades hub and its subpages', () => {
    expect(current('/afl')).toEqual(['AFL Trades']);
    expect(current('/afl/trades')).toEqual(['AFL Trades']);
    expect(current('/afl/trades/general-managers')).toEqual(['AFL Trades']);
    expect(current('/afl/trades/method')).toEqual(['AFL Trades']);
    expect(current('/afl/stories/jeremy-cameron')).toEqual(['AFL Trades']);
    expect(current('/')).toEqual(['Home']);
  });

  it('marks no tab when told the page is in no section', () => {
    navigation.pathname = '/afl/trades/no-such-trade';
    render(<PublicNavigation markCurrentPage={false} />);
    for (const link of screen.getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });

  it('hides the draft record until a reviewed factual release is published', () => {
    navigation.pathname = '/draft/trades';
    render(<PublicNavigation />);
    expect(screen.queryByRole('link', { name: 'Draft record' })).toBeNull();
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href')).not.toMatch(/^\/draft(\/|$)/);
      // A /draft page still resolves, but no tab claims it.
      expect(link).not.toHaveAttribute('aria-current');
    }
  });
});
