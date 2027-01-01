import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { FantasyHomePage } from '@/components/fantasyHome/FantasyHomePage';
import { TippingHomePage } from '@/components/tipping/TippingHomePage';

beforeAll(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
});

const linksIn = (landmark: HTMLElement) =>
  within(landmark)
    .getAllByRole('link', { hidden: true })
    .map((link) => [
      link.getAttribute('aria-label') ?? link.textContent,
      link.getAttribute('href'),
    ]);

describe('the Fantasy and Tipping front pages', () => {
  it('each send their header, closing card and footer links to their own product', () => {
    const { unmount } = render(<FantasyHomePage />);
    expect(linksIn(screen.getByRole('navigation', { name: 'Primary' }))).toEqual([
      ['Statly Fantasy home', '/'],
      ['Join with code', '/leagues/join'],
      ['Sign in', '/login?next=%2Fdashboard'],
    ]);
    expect(linksIn(screen.getByRole('region', { name: 'Start a league' }))).toEqual([
      ['Create account', '/register?next=%2Fleagues%2Fnew'],
      ['Sign in', '/login?next=%2Fdashboard'],
    ]);
    expect(linksIn(screen.getByRole('navigation', { name: 'Footer' }))).toEqual([
      ['Sign in', '/login?next=%2Fdashboard'],
      ['Create account', '/register'],
      ['Join league', '/leagues/join'],
      ['Move from Ultimate Footy', '/ultimate-footy'],
      ['Statly home', 'https://statly.com.au'],
      ['AFL Trades', 'https://statly.com.au/afl'],
      ['Statly Tipping', 'https://tipping.statly.com.au'],
    ]);
    unmount();

    render(<TippingHomePage />);
    expect(linksIn(screen.getByRole('navigation', { name: 'Primary' }))).toEqual([
      ['Statly Tipping home', '/'],
      ['Join with code', '/login?next=%2Ftipping%2Fcomps'],
      ['Sign in', '/login?next=%2Ftipping%2Fhub'],
    ]);
    expect(linksIn(screen.getByRole('region', { name: 'Start a comp' }))).toEqual([
      ['Create account', '/register?next=%2Ftipping%2Fhub'],
      ['Sign in', '/login?next=%2Ftipping%2Fhub'],
    ]);
    expect(linksIn(screen.getByRole('navigation', { name: 'Footer' }))).toEqual([
      ['Sign in', '/login?next=%2Ftipping%2Fhub'],
      ['Create account', '/register?next=%2Ftipping%2Fhub'],
      ['Statly home', 'https://statly.com.au'],
      ['AFL Trades', 'https://statly.com.au/afl'],
      ['Statly Fantasy', 'https://fantasy.statly.com.au'],
    ]);
  });
});
