import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navigation = vi.hoisted(() => ({ pathname: '/tipping/hub' }));
vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      uid: 'user-1',
      displayName: 'Rob Addison',
      email: 'rob@statly.com.au',
      photoURL: null,
      providerIds: ['google.com'],
    },
    initialUserId: 'user-1',
    logout: vi.fn(async () => undefined),
    loading: false,
  }),
}));

import { AflTradesSubNav } from '@/components/aflTradesHome/AflTradesSubNav';
import { FantasyHomePage } from '@/components/fantasyHome/FantasyHomePage';
import MainNavigation from '@/components/navigation/MainNavigation';
import { getStatlyProductHref } from '@/components/navigation/statlyProducts';
import { TippingAppShell } from '@/components/tipping/TippingAppShell';
import { TippingHomePage } from '@/components/tipping/TippingHomePage';
import { TippingHub } from '@/components/tipping/TippingHub';

// jsdom has none; the landing pages watch their masthead wordmark with it.
beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
});
afterEach(() => vi.unstubAllGlobals());

function productBarLinks() {
  return within(screen.getByRole('navigation', { name: 'Statly' }))
    .getAllByRole('link')
    .map((link) => [
      link.textContent,
      link.getAttribute('href'),
      link.getAttribute('aria-current'),
    ]);
}

describe('TippingAppShell isolation and cross-product links', () => {
  it('renders Tipping-only primary navigation and excludes Fantasy app chrome', () => {
    navigation.pathname = '/tipping/hub';
    render(
      <TippingAppShell>
        <h1>Tipping hub</h1>
      </TippingAppShell>
    );

    const tippingNav = screen.getByRole('navigation', { name: 'Tipping' });
    expect(
      within(tippingNav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      ['Hub', '/tipping/hub'],
      ['My tips', '/tipping/play'],
      ['Gauntlet', '/tipping/gauntlet'],
      ['Comps', '/tipping/comps'],
    ]);
    expect(within(tippingNav).getByRole('link', { name: 'Hub' })).toHaveAttribute(
      'aria-current',
      'page'
    );

    // Fantasy navigation and tools must never leak into Tipping.
    expect(screen.queryByRole('link', { name: 'Players' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Draft Hub' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).toBeNull();
    expect(screen.queryByPlaceholderText('Search players')).toBeNull();

    // The row above the header and the footer connect Tipping to the rest of Statly.
    expect(productBarLinks()).toEqual([
      ['Home', 'https://statly.com.au', null],
      ['AFL Trades', 'https://statly.com.au/afl', null],
      ['Fantasy', 'https://fantasy.statly.com.au', null],
      ['Tipping', '/tipping/hub', 'true'],
    ]);
    const footerProducts = screen.getByRole('navigation', { name: 'Statly products' });
    expect(within(footerProducts).getByRole('link', { name: 'Statly home' })).toHaveAttribute(
      'href',
      'https://statly.com.au'
    );
    expect(within(footerProducts).getByRole('link', { name: 'AFL Trades' })).toHaveAttribute(
      'href',
      'https://statly.com.au/afl'
    );
    expect(within(footerProducts).getByRole('link', { name: 'Statly Fantasy' })).toHaveAttribute(
      'href',
      'https://fantasy.statly.com.au'
    );
  });

  it('closes the mobile tipping drawer when Escape is pressed', () => {
    navigation.pathname = '/tipping/hub';
    render(
      <TippingAppShell>
        <h1>Tipping hub</h1>
      </TippingAppShell>
    );

    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Tipping menu' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('respects currentHref override for signed-out product landing pages', () => {
    expect(getStatlyProductHref('tipping', 'tipping')).toBe('/tipping/hub');
    expect(getStatlyProductHref('tipping', 'tipping', { currentHref: '/' })).toBe('/');
    expect(getStatlyProductHref('fantasy', 'fantasy')).toBe('/dashboard');
    expect(getStatlyProductHref('fantasy', 'fantasy', { currentHref: '/' })).toBe('/');
  });
});

describe('the way back to statly.com.au from Fantasy and Tipping', () => {
  it.each([
    [
      'the signed-in Fantasy header',
      <MainNavigation key="app" />,
      ['Fantasy', '/dashboard', 'true'],
      ['Tipping', 'https://tipping.statly.com.au', null],
    ],
    [
      'the Fantasy landing page',
      <FantasyHomePage key="fantasy" />,
      ['Fantasy', '/', 'true'],
      ['Tipping', 'https://tipping.statly.com.au', null],
    ],
    [
      'the Tipping landing page',
      <TippingHomePage key="tipping" />,
      ['Fantasy', 'https://fantasy.statly.com.au', null],
      ['Tipping', '/', 'true'],
    ],
  ])('shows Home and AFL Trades on %s without opening a menu', (_name, page, fantasy, tipping) => {
    navigation.pathname = '/dashboard';
    render(page);
    expect(productBarLinks()).toEqual([
      ['Home', 'https://statly.com.au', null],
      ['AFL Trades', 'https://statly.com.au/afl', null],
      fantasy,
      tipping,
    ]);
  });
});

describe('TippingHub', () => {
  it('displays round progress, upcoming matches and private comps', () => {
    render(
      <TippingHub
        displayName="Rob"
        round={{
          season: 2026,
          round: 4,
          rounds: [1, 2, 3, 4],
          tipped: 1,
          correct: 0,
          marginError: null,
          nextLockAt: '2026-04-09T09:30:00.000Z',
          matches: [
            {
              matchUid: 'm-1',
              homeTeam: 'Carlton',
              awayTeam: 'Richmond',
              venue: 'MCG',
              startTimeUtc: '2026-04-09T09:30:00.000Z',
              locked: false,
              isMarginMatch: true,
              myTip: { pickedClub: 'Carlton', margin: 18 },
              outcome: 'pending',
              homePoints: null,
              awayPoints: null,
              winner: null,
              split: null,
            },
            {
              matchUid: 'm-2',
              homeTeam: 'Geelong',
              awayTeam: 'Hawthorn',
              venue: 'MCG',
              startTimeUtc: '2026-04-10T09:30:00.000Z',
              locked: false,
              isMarginMatch: false,
              myTip: null,
              outcome: 'pending',
              homePoints: null,
              awayPoints: null,
              winner: null,
              split: null,
            },
          ],
        }}
        comps={[
          {
            id: 'comp-1',
            name: 'Office Footy',
            season: 2026,
            memberCount: 14,
            isOwner: true,
            myRank: 2,
            jokerEnabled: false,
            ownTips: false,
            myPoints: 21,
          },
        ]}
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Tipping hub · Rob' })).toBeVisible();
    expect(screen.getByText('1 of 2')).toBeVisible();
    expect(screen.getByText('Tip: Carlton by 18')).toBeVisible();
    expect(screen.getByText('Not tipped')).toBeVisible();
    expect(screen.getByRole('link', { name: /Office Footy/ })).toHaveAttribute(
      'href',
      '/tipping/comps/comp-1'
    );
    expect(screen.getByText('#2')).toBeVisible();
  });
});

describe('TippingHomePage', () => {
  it('renders a real upcoming round preview and Statly cross-product links', () => {
    render(
      <TippingHomePage
        preview={{
          season: 2026,
          round: 5,
          nextLockAt: '2026-04-16T09:30:00.000Z',
          matches: [
            {
              matchUid: 'm-1',
              homeTeam: 'Sydney',
              awayTeam: 'Collingwood',
              venue: 'SCG',
              startTimeUtc: '2026-04-16T09:30:00.000Z',
              locked: false,
              isMarginMatch: true,
            },
          ],
        }}
      />
    );

    expect(screen.getByRole('heading', { name: '2026 · Round 5' })).toBeVisible();
    expect(screen.getByRole('link', { name: /Sign in to tip Round 5/ })).toHaveAttribute(
      'href',
      '/login?next=%2Ftipping%2Fplay'
    );
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'AFL Trades' })).toHaveAttribute(
      'href',
      'https://statly.com.au/afl'
    );
    expect(within(footer).getByRole('link', { name: 'Statly Fantasy' })).toHaveAttribute(
      'href',
      'https://fantasy.statly.com.au'
    );
  });
});

describe('AflTradesSubNav', () => {
  it.each([
    ['/afl', 'Overview'],
    ['/afl/trades', 'Every trade'],
    ['/afl/trades/general-managers', 'General managers'],
    ['/afl/trades/method', 'Method'],
    ['/afl/stories/jeremy-cameron', 'Stories'],
  ])('marks %s active on %s', (pathname, expectedLabel) => {
    navigation.pathname = pathname;
    const { unmount } = render(<AflTradesSubNav />);
    const nav = screen.getByRole('navigation', { name: 'AFL Trades sections' });
    const active = within(nav)
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page')
      .map((link) => link.getAttribute('aria-label') ?? link.textContent);
    expect(active).toEqual([expectedLabel]);
    unmount();
  });
});
