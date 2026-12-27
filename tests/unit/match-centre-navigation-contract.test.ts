import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { isNavActive } from '@/components/navigation/navigationConfig';

function readRepoFile(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('live scoring and AFL match route ownership', () => {
  it('keeps Live Scoring primary and leaves AFL matches separate from league matchups', () => {
    const navigation =
      readRepoFile('src/components/navigation/MainNavigation.tsx') +
      '\n' +
      readRepoFile('src/components/navigation/navigationConfig.tsx');
    const matchesPage = readRepoFile('src/app/(app)/matches/page.tsx');
    const liveScoringPage = readRepoFile('src/app/(app)/live-scoring/page.tsx');

    expect(navigation).toContain("name: 'Live Scoring'");
    expect(navigation).toContain("href: '/live-scoring'");
    expect(navigation).not.toContain("name: 'Match Centre'");
    expect(navigation).toContain("name: 'AFL Matches'");
    expect(navigation).toContain("href: '/matches'");
    expect(isNavActive('/matches/match-1', '/matches')).toBe(true);
    expect(isNavActive('/live-scoring/league-1', '/live-scoring')).toBe(true);
    expect(isNavActive('/matches/match-1', '/live-scoring')).toBe(false);

    expect(matchesPage).toContain('RealTimeMatchCenter');
    expect(liveScoringPage).toContain('LeagueMatchupsPanel');
    expect(liveScoringPage).toContain('LeagueToolPage');
    expect(liveScoringPage).not.toContain('LiveScoringMatchup');
  });

  it('keeps one page title above the reusable live match section', () => {
    const matchesPage = readRepoFile('src/app/(app)/matches/page.tsx');
    const realTimeMatchCenter = readRepoFile('src/components/advanced/RealTimeMatchCenter.tsx');

    expect(matchesPage).toContain('<h1 className="heading-page">Match Centre</h1>');
    expect(realTimeMatchCenter).toContain(
      '<h2 className="heading-section text-foreground">Live Match Centre</h2>'
    );
    expect(realTimeMatchCenter).not.toContain('<h1');
  });

  it('contains the live-section tabs within the match centre on narrow screens', () => {
    const realTimeMatchCenter = readRepoFile('src/components/advanced/RealTimeMatchCenter.tsx');

    expect(realTimeMatchCenter).toContain('max-w-full');
    expect(realTimeMatchCenter).toContain('overflow-x-auto');
    expect(realTimeMatchCenter).toContain('overscroll-x-contain');
  });
});
