import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import TradeCentrePage from '@/app/tradecentre/page';

function readRepoFile(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('tradecentre gateway route ownership', () => {
  it('keeps /tradecentre owned by the public AFL Draft & Trade Hub', () => {
    let thrown: unknown;
    try {
      TradeCentrePage();
    } catch (error) {
      thrown = error;
    }
    // `redirect` throws, naming where it sends the reader in the error's digest.
    expect((thrown as { digest?: string }).digest?.split(';')).toEqual(
      expect.arrayContaining(['NEXT_REDIRECT', '/afl/trades'])
    );
  });

  it('redirects the former standalone league route into the embedded Trade Centre', () => {
    const page = readRepoFile('src/app/(app)/leagues/[id]/trades/page.tsx');

    expect(page).toContain("new URLSearchParams({ tab: 'trades' })");
    expect(page).toContain('redirect(`/leagues/${encodeURIComponent(id)}?${target.toString()}`)');
    expect(page).toContain("target.set('playerId', query.playerId)");
    expect(page).toContain("target.set('ownerMemberId', query.ownerMemberId)");
    expect(page).not.toContain('LeagueTradeProposalForm');
    expect(page).not.toContain('/api/trades/list');
  });

  it('keeps fantasy trade mutations on the league-scoped canonical API', () => {
    const panel = ['LeagueTradeCentrePanel.tsx', 'useTradeCentre.ts']
      .map((name) => readRepoFile(`src/components/league/trades/${name}`))
      .join('\n');
    const leagueTabs = [
      'LeagueTabs.tsx',
      'leagueTabPanels.tsx',
      'leagueTabModel.ts',
      'LeagueTabNav.tsx',
      'LeagueDraftTab.tsx',
      'useLeagueTabs.ts',
    ]
      .map((name) => readRepoFile(`src/components/league/${name}`))
      .join('\n');

    expect(panel).toContain('/api/leagues/${encodeURIComponent(leagueId)}/trades');
    expect(panel).not.toContain("postCommand('/api/trades");
    expect(leagueTabs).toContain("import('./trades/LeagueTradeCentrePanel')");
    expect(leagueTabs).toContain('module.LeagueTradeCentrePanel');
    expect(leagueTabs).not.toContain('LeagueTradeProposalForm');
  });

  it('keeps the Firestore-backed fantasy trade routes and shell removed', () => {
    const removed = [
      'src/app/api/trades/route.ts',
      'src/app/api/trades/list/route.ts',
      'src/app/api/trades/review/route.ts',
      'src/pages/api/listTrades.ts',
      'src/pages/api/tradeReview.ts',
      'src/lib/tradeReviewEngine.ts',
      'src/state/tradeReviewStore.ts',
      'src/components/TradeReview.tsx',
      'src/app/tradecentre/TradeCentreShellClient.tsx',
    ];

    for (const path of removed) {
      expect(existsSync(join(process.cwd(), path)), path).toBe(false);
    }
  });
});
