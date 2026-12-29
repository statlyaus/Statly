import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const navigation = vi.hoisted(() => ({ pathname: '/draft/trades' }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => navigation.pathname,
}));

import PublicRouteLayout from '../../src/app/(public)/layout';
import HomePage from '../../src/app/(public)/page';
import AflHubPage from '../../src/app/(public)/afl/page';
import DraftLayout, { metadata as draftMetadata } from '../../src/app/(public)/draft/layout';
import { AFL_TRADE_METHODOLOGY_HREF } from '@/types/aflTradeIntelligence/methodologyHref';
import nextConfig from '../../next.config.mjs';

describe('public AFL draft trade routing', () => {
  beforeEach(() => {
    navigation.pathname = '/draft/trades';
  });

  it('leads the Statly homepage with all three product hubs and hides the draft record', async () => {
    const { container } = render(await HomePage());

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
    // Hidden until a reviewed factual release is published: the /draft pages are empty.
    expect(screen.queryByRole('heading', { name: 'The draft and trade record' })).toBeNull();
    const hrefs = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(hrefs.filter((href) => href?.startsWith('/draft'))).toEqual([]);
  });

  it('hosts the AFL Trades hub at /afl with valued trades fallback when bundle is unavailable', async () => {
    const { container } = render(await AflHubPage());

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
    const hrefs = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(hrefs.filter((href) => href?.startsWith('/draft'))).toEqual([]);
  });

  it('keeps local unauthenticated app routes out of the public site shell and links products by dedicated host', async () => {
    const { container } = render(<PublicRouteLayout>{await HomePage()}</PublicRouteLayout>);

    const hrefs = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    for (const href of hrefs) {
      expect(href).not.toMatch(/^\/(dashboard|login|signup|league|leagues|app)(\/|$)/);
    }
  });

  it('provides one public main landmark and skip navigation, and hides the draft record', async () => {
    render(<PublicRouteLayout>{await HomePage()}</PublicRouteLayout>);

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content'
    );
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');

    const primaryNavigation = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(primaryNavigation).queryByRole('link', { name: 'Draft record' })).toBeNull();
    const tradesLink = within(primaryNavigation).getByRole('link', { name: 'AFL Trades' });
    expect(tradesLink).toHaveAttribute('href', '/afl');
    expect(tradesLink).not.toHaveAttribute('aria-current');

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).queryByRole('link', { name: 'Outcomes methodology' })).toBeNull();
    expect(within(footer).getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
      'href',
      '/privacy'
    );
    expect(within(footer).getByRole('link', { name: 'Terms of service' })).toHaveAttribute(
      'href',
      '/terms'
    );
  });

  it('keeps the empty /draft pages out of search but lets crawlers follow their links', () => {
    expect(draftMetadata.robots).toEqual({ index: false, follow: true });
  });

  it('keeps AuthProvider out of the root layout and inside the app/auth route groups', () => {
    const rootLayout = readRequiredFile('src/app/layout.tsx');
    const appLayout = readRequiredFile('src/app/(app)/layout.tsx');
    const authLayout = readRequiredFile('src/app/(auth)/layout.tsx');

    expect(rootLayout).not.toContain('AuthProvider');
    expect(appLayout).toContain('AuthProvider');
    expect(authLayout).toContain('AuthProvider');
  });

  it('keeps the draft hub status action and leaves the fantasy app out', () => {
    render(
      <DraftLayout>
        <main>Draft child</main>
      </DraftLayout>
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'AFL Draft & Trade Outcomes' })
    ).toBeVisible();
    expect(screen.getByText(/Explore AFL trades, draft selections, pick movement/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Outcome publication status' })).toHaveAttribute(
      'href',
      '/draft/outcomes'
    );
    expect(screen.queryByRole('link', { name: /fantasy/i })).toBeNull();
    expect(screen.getByRole('link', { name: /trade archive/i })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: /draft history/i })).toHaveAttribute(
      'href',
      '/draft/drafts'
    );
  });

  it('marks the outcome status destination independently from the archive route', () => {
    navigation.pathname = '/draft/outcomes';
    render(
      <DraftLayout>
        <div>Outcome status child</div>
      </DraftLayout>
    );

    const hubNavigation = screen.getByRole('navigation', {
      name: 'AFL Draft and Trade Outcomes sections',
    });
    expect(within(hubNavigation).getByRole('link', { name: /outcomes/i })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(hubNavigation).getByRole('link', { name: /trade archive/i })).not.toHaveAttribute(
      'aria-current'
    );
  });

  it('marks draft history independently and exposes both draft routes', () => {
    navigation.pathname = '/draft/drafts/2025';
    render(
      <DraftLayout>
        <div>Draft history child</div>
      </DraftLayout>
    );

    const hubNavigation = screen.getByRole('navigation', {
      name: 'AFL Draft and Trade Outcomes sections',
    });
    expect(within(hubNavigation).getByRole('link', { name: /draft history/i })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(hubNavigation).getByRole('link', { name: /trade archive/i })).not.toHaveAttribute(
      'aria-current'
    );
    expect(readRequiredFile('src/app/(public)/draft/drafts/page.tsx')).toContain(
      'draftHistoryReadService.listYears'
    );
    expect(readRequiredFile('src/app/(public)/draft/drafts/[year]/page.tsx')).toContain(
      'draftHistoryReadService.readYear'
    );
  });

  it('sends the retired methodology and empty trade archive to the live trade method page', async () => {
    const redirects = await nextConfig.redirects!();

    // The archive comes back with a reviewed factual release, so its redirect must not be permanent.
    expect(redirects).toEqual(
      expect.arrayContaining([
        {
          source: '/draft/trades/methodology',
          destination: '/afl/trades/method',
          permanent: true,
        },
        { source: '/draft/trades', destination: '/afl/trades/method', permanent: false },
      ])
    );
    expect(AFL_TRADE_METHODOLOGY_HREF).toBe('/afl/trades/method');
  });

  it('reads each archived trade through the governed runtime', () => {
    const detailRoute = readRequiredFile('src/app/(public)/draft/trades/[tradeId]/page.tsx');

    expect(detailRoute).toContain('export default async function DraftTradeDetailPage');
    expect(detailRoute).toContain("export const dynamic = 'force-dynamic'");
    expect(detailRoute).toContain("from '@/lib/draftTrades/read'");
    expect(detailRoute).not.toMatch(/developmentWorkbook|development_preview/);
    expect(detailRoute).not.toMatch(/legacy/i);
  });

  it('routes every public AFL trade read through the isolated governed runtime', () => {
    const callers = [
      'src/app/(public)/draft/outcomes/page.tsx',
      'src/app/(public)/draft/drafts/[year]/page.tsx',
      'src/lib/draftTrades/read.ts',
      'src/app/api/draft-trades/outcomes/route.ts',
      'src/app/api/draft-trades/methodology/route.ts',
    ];

    for (const caller of callers) {
      const source = readRequiredFile(caller);
      expect(source).toContain('getPublicAflTradeReadRuntime');
      expect(source).not.toMatch(/afl(?:DraftTrade)?PrePublication\w*ReadService/);
      expect(source).not.toMatch(/firebase|firestore|leagueId|userId/i);
    }

    // The archive pages reach that runtime through src/lib/draftTrades/read.ts, checked above.
    for (const page of [
      'src/app/(public)/draft/trades/page.tsx',
      'src/app/(public)/draft/trades/[tradeId]/page.tsx',
    ]) {
      const source = readRequiredFile(page);
      expect(source).toContain("from '@/lib/draftTrades/read'");
      expect(source).not.toMatch(/afl(?:DraftTrade)?PrePublication\w*ReadService/);
      expect(source).not.toMatch(/firebase|firestore|leagueId|userId/i);
    }
  });

  it('reads the reviewed trade records for a club', () => {
    const clubRoute = readRequiredFile('src/app/(public)/draft/clubs/[clubSlug]/page.tsx');

    expect(clubRoute).toContain('listDraftTradeRefsByClub(normalizedClubSlug)');
  });
});
