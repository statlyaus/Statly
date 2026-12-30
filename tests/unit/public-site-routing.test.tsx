import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

function readRequiredFile(relativePath: string): string {
  const absolutePath = join(process.cwd(), relativePath);
  expect(existsSync(absolutePath), `${relativePath} should exist`).toBe(true);
  return readFileSync(absolutePath, 'utf8');
}

vi.mock('next/font/google', () => {
  const font = () => ({ className: 'font', variable: 'font' });
  return { Inter: font, Permanent_Marker: font, Caveat: font, Newsreader: font, Oswald: font };
});

vi.mock('@/components/PerformanceMonitor', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/ErrorBoundary', () => ({
  PageErrorBoundary: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/contexts/AuthContext', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="auth-provider">{children}</div>
  ),
}));

// The trade pages are not being served in these tests; the home page then shows only its own links.
vi.mock('@/server/aflTradeIntelligence/publication/publicTradeStoryReads', () => ({
  publicTradeStoryReads: { listStories: async () => ({ available: false }) },
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/privacy',
}));

import PublicRouteLayout from '../../src/app/(public)/layout';
import HomePage from '../../src/app/(public)/page';
import AflHubPage from '../../src/app/(public)/afl/page';
import nextConfig from '../../next.config.mjs';

describe('public site routing', () => {
  it('leads the Statly homepage with all three product hubs', async () => {
    render(await HomePage());

    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'afl trades, fantasy and tipping.',
    });

    expect(heading).toBeVisible();
    expect(heading).not.toHaveClass('sr-only');
    // The masthead opens each product; its card below starts something in it.
    const destinations = {
      'Open AFL Trades': '/afl',
      'See every trade': '/afl/trades',
      'Pick your club': '/afl#club-logos',
      'Compare general managers': '/afl/trades/general-managers',
      'How trades are valued': '/afl/trades/method',
      'Open Fantasy': 'https://fantasy.statly.com.au',
      'Create a league': 'https://fantasy.statly.com.au/leagues/new',
      'Join a league': 'https://fantasy.statly.com.au/leagues/join',
      'Renew a league': 'https://fantasy.statly.com.au/commissioner',
      'Practise a draft against bots': 'https://fantasy.statly.com.au/drafts/practice',
      'Open Tipping': 'https://tipping.statly.com.au',
      'Start a comp': 'https://tipping.statly.com.au/tipping/comps#create-heading',
      'Join a comp': 'https://tipping.statly.com.au/tipping/comps#join-heading',
      'Renew a comp': 'https://tipping.statly.com.au/tipping/comps',
      'Enter your tips': 'https://tipping.statly.com.au/tipping/play',
    };
    for (const [name, href] of Object.entries(destinations)) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('hosts the AFL Trades hub at /afl with valued trades fallback when bundle is unavailable', async () => {
    render(await AflHubPage());

    const promise = screen.getByRole('heading', {
      level: 1,
      name: 'Which club came out ahead in every AFL trade since 2019',
    });

    expect(promise).toBeVisible();
    expect(screen.getByRole('link', { name: 'See every trade' })).toHaveAttribute(
      'href',
      '/afl/trades'
    );
    expect(screen.getByRole('link', { name: 'How this works' })).toHaveAttribute(
      'href',
      '/afl/trades/method'
    );
  });

  it('keeps local unauthenticated app routes out of the public site shell and links products by dedicated host', async () => {
    const { container } = render(<PublicRouteLayout>{await HomePage()}</PublicRouteLayout>);

    const hrefs = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    for (const href of hrefs) {
      expect(href).not.toMatch(/^\/(dashboard|login|signup|league|leagues|app)(\/|$)/);
    }
  });

  it('provides one public main landmark and skip navigation', async () => {
    render(<PublicRouteLayout>{await HomePage()}</PublicRouteLayout>);

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content'
    );
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');

    const primaryNavigation = screen.getByRole('navigation', { name: 'Primary' });
    const tradesLink = within(primaryNavigation).getByRole('link', { name: 'AFL Trades' });
    expect(tradesLink).toHaveAttribute('href', '/afl');
    expect(tradesLink).not.toHaveAttribute('aria-current');

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
      'href',
      '/privacy'
    );
    expect(within(footer).getByRole('link', { name: 'Terms of service' })).toHaveAttribute(
      'href',
      '/terms'
    );
  });

  it('keeps AuthProvider out of the root layout and inside the app/auth route groups', () => {
    const rootLayout = readRequiredFile('src/app/layout.tsx');
    const appLayout = readRequiredFile('src/app/(app)/layout.tsx');
    const authLayout = readRequiredFile('src/app/(auth)/layout.tsx');

    expect(rootLayout).not.toContain('AuthProvider');
    expect(appLayout).toContain('AuthProvider');
    expect(authLayout).toContain('AuthProvider');
  });

  it('sends the old draft and trade record to the live trade pages', async () => {
    const redirects = await nextConfig.redirects!();
    // The same matcher Next.js uses for a redirect's source; the first match wins.
    const destinationOf = (pathname: string) =>
      redirects.find(({ source }) => getPathMatch(source, { strict: true })(pathname) !== false)
        ?.destination;

    expect(destinationOf('/draft/trades/methodology')).toBe('/afl/trades/method');
    for (const pathname of [
      '/draft',
      '/draft/trades',
      '/draft/trades/4512',
      '/draft/drafts/2019',
      '/draft/clubs/geelong',
      '/draft/outcomes/methodology',
    ]) {
      expect(destinationOf(pathname), pathname).toBe('/afl/trades');
    }
    // A draft room address in the phone app's notifications is not part of the old record.
    expect(destinationOf('/draft/cm4x9draft')).toBeUndefined();
    expect(destinationOf('/drafts/history')).toBeUndefined();
  });
});
