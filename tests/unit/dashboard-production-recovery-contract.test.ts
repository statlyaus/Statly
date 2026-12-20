import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();

function readRepoFile(path: string): string {
  return readFileSync(join(repoRoot, path), 'utf8');
}

describe('dashboard production recovery route contract', () => {
  it('keeps dashboard owned by the recovered top-level app route', () => {
    expect(existsSync(join(repoRoot, 'src/app/dashboard/page.tsx'))).toBe(true);
    expect(existsSync(join(repoRoot, 'src/app/dashboard/DashboardClient.tsx'))).toBe(true);
    expect(existsSync(join(repoRoot, 'src/app/(app)/dashboard/page.tsx'))).toBe(false);
    expect(existsSync(join(repoRoot, 'src/app/(app)/dashboard/ClientShell.tsx'))).toBe(false);

    const dashboardPage = readRepoFile('src/app/dashboard/page.tsx');
    expect(dashboardPage).toContain("import DashboardClient from './DashboardClient'");
    expect(dashboardPage).toContain("import { AuthProvider } from '@/contexts/AuthContext'");
    expect(dashboardPage).toMatch(/<DashboardClient[\s/]/);

    const appLayout = readRepoFile('src/components/navigation/AppLayout.tsx');
    expect(appLayout).toContain("import MainNavigation from './MainNavigation'");
    expect(appLayout).toMatch(/<MainNavigation[\s/]/);
    expect(appLayout).toContain('href="#main-content"');
    expect(appLayout).toContain('Skip to content');
  });

  it('keeps public AFL Draft and Trade Outcomes separate from the fantasy Trade Centre', () => {
    const tradeCentreRoute = readRepoFile('src/app/tradecentre/page.tsx');
    expect(tradeCentreRoute).toContain("redirect('/draft/trades')");
    expect(tradeCentreRoute).not.toContain('/leagues/');
    expect(tradeCentreRoute).not.toContain('leagueMember.findFirst');

    const publicHome = readRepoFile('src/app/(public)/page.tsx');
    const aflHub = readRepoFile('src/app/(public)/afl/page.tsx');
    expect(publicHome).toContain("href: '/afl/trades'");
    expect(aflHub).toContain('href="/afl/trades"');
    // The draft record is hidden until a reviewed factual release is published.
    expect(publicHome).not.toContain("href: '/draft/trades'");
    expect(publicHome).not.toContain('/dashboard');
    expect(publicHome).not.toContain('Draft & Trade Hub');

    const publicLayout = readRepoFile('src/components/navigation/PublicSiteShell.tsx');
    const publicNavigation = readRepoFile('src/components/navigation/PublicNavigation.tsx');
    expect(readRepoFile('src/app/(public)/layout.tsx')).toContain('PublicSiteShell');
    expect(publicLayout).toContain('PublicNavigation');
    expect(publicNavigation).toContain("href: '/afl'");
    expect(publicNavigation).not.toContain("href: '/draft/trades'");
    expect(publicNavigation).not.toContain('/dashboard');
    expect(publicLayout).not.toContain('Draft & Trade Hub');
    expect(publicNavigation).not.toContain('Draft & Trade Hub');

    const navigation =
      readRepoFile('src/components/navigation/MainNavigation.tsx') +
      '\n' +
      readRepoFile('src/components/navigation/navigationConfig.tsx');
    expect(navigation).not.toContain("href: '/tradecentre'");
    expect(navigation).not.toContain('/tradecentre');
    expect(navigation).toContain("name: 'Waivers & Trades'");

    const rostersPage = readRepoFile('src/app/(app)/rosters/page.tsx');
    expect(rostersPage).not.toContain('/tradecentre');
  });

  it('removes old internal/demo nav labels from production navigation', () => {
    const navigation =
      readRepoFile('src/components/navigation/MainNavigation.tsx') +
      '\n' +
      readRepoFile('src/components/navigation/navigationConfig.tsx');
    expect(navigation).not.toContain('LM Tools');
    expect(navigation).not.toContain('Live Test');
    expect(navigation).not.toContain('Migration Demo');
    expect(navigation).toContain("name: 'Dashboard'");
    expect(navigation).toContain("name: 'Draft Hub'");
  });

  it('consolidates the league directory into the dashboard route', () => {
    const leaguesPage = readRepoFile('src/app/(app)/leagues/page.tsx');
    const dashboard =
      readRepoFile('src/components/dashboard/ModularDashboard.tsx') +
      '\n' +
      readRepoFile('src/components/dashboard/DashboardCards.tsx');
    const navigation =
      readRepoFile('src/components/navigation/MainNavigation.tsx') +
      '\n' +
      readRepoFile('src/components/navigation/navigationConfig.tsx');
    const nextConfig = readRepoFile('next.config.mjs');

    expect(leaguesPage).toContain("import { redirect } from 'next/navigation'");
    expect(leaguesPage).toContain("redirect('/dashboard')");
    expect(nextConfig).toContain("source: '/leagues'");
    expect(nextConfig).toContain("destination: '/dashboard'");

    expect(dashboard).toContain("'/api/dashboard/home'");
    expect(dashboard).toContain('Your leagues');
    expect(dashboard).toContain('Needs you now');
    expect(dashboard).toContain('id="leagues"');
    expect(dashboard).not.toContain('League command center');
    expect(dashboard).not.toContain('statly-stadium-hero');
    expect(dashboard).not.toContain('getLeagueOverview');
    expect(dashboard).not.toContain('index === 1 ? 2 : 12');
    expect(dashboard).not.toContain('Active Leagues');
    expect(dashboard).not.toContain('isFeatured');
    expect(dashboard).not.toContain('Attention Now');
    expect(dashboard).not.toContain('League Coverage');
    expect(dashboard).not.toContain('Operations Queue');
    expect(dashboard).not.toContain('Overview Health');
    expect(dashboard).not.toContain('All-League Summary');
    expect(dashboard).not.toContain('Setup Health');
    expect(dashboard).not.toContain("This Week's Matchups");
    expect(dashboard).not.toContain('Top Waiver Targets');
    expect(dashboard).not.toContain('Standings Snapshot');
    expect(dashboard).not.toContain('Draft Room Pulse');
    expect(dashboard).not.toContain('Welcome back');
    expect(dashboard).not.toContain('Track your leagues');
    expect(dashboard).not.toContain('Performance Snapshot');
    expect(dashboard).not.toContain('Account overview');
    expect(dashboard).not.toContain('Market Intel');
    expect(dashboard).not.toContain('Season scoring leaders');
    expect(navigation).not.toContain("name: 'Leagues'");
    expect(navigation).not.toContain("href: '/dashboard#leagues'");
  });
});
