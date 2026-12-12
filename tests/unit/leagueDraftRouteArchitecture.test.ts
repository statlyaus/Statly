import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('league draft route architecture', () => {
  it('requires league membership before draft state reads', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/app/api/leagues/[id]/draft/route.ts'),
      'utf8'
    );

    expect(source).toContain("import { getAuthenticatedUserId } from '@/lib/serverAuth'");
    expect(source).toContain('getLeagueMembershipAccess');
    expect(source).not.toContain('verifyLeagueMembership(');
    expect(source).toContain('const userId = await getAuthenticatedUserId(req);');
    expect(source).toContain('const access = await getLeagueMembershipAccess(leagueId, userId);');
    expect(source).toContain('!access.isMember');
    expect(source).toContain('canManage: access.canManage');
    expect(source).toContain('memberCount');
    expect(source).toContain('maxTeams');
    expect(source.indexOf('getAuthenticatedUserId(req)')).toBeLessThan(
      source.indexOf('prisma.league.findUnique')
    );
    expect(source.indexOf('prisma.league.findUnique')).toBeLessThan(
      source.indexOf('getLeagueMembershipAccess(leagueId, userId)')
    );
    expect(source.indexOf('!access.isMember')).toBeLessThan(
      source.indexOf('getLeagueDraftOperationalReadiness(prisma')
    );
  });

  it('decides the league from Prisma only and exposes no legacy POST', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/app/api/leagues/[id]/draft/route.ts'),
      'utf8'
    );

    expect(source).not.toContain('firebaseAdmin');
    expect(source).not.toContain('adminDb');
    expect(source).not.toMatch(/export async function POST/);
  });

  it('keeps draft creation league-scoped without hidden link reconciliation', () => {
    const draftRouteSource = readFileSync(
      join(process.cwd(), 'src/app/api/drafts/route.ts'),
      'utf8'
    );
    const draftManagerSource = readFileSync(
      join(process.cwd(), 'src/components/league/draftManager/useDraftManager.ts'),
      'utf8'
    );

    expect(draftRouteSource).toContain('leagueId: result.league.id');
    expect(draftRouteSource).toContain('league: {');
    expect(draftRouteSource).toContain('id: result.league.id');
    expect(draftManagerSource).not.toContain('link-draft');
    expect(existsSync(join(process.cwd(), 'src/app/api/leagues/[id]/link-draft/route.ts'))).toBe(
      false
    );
    expect(draftManagerSource).toContain('createdDraft.leagueId === league.id');
    expect(draftManagerSource).toContain('createdDraft.league?.id === league.id');
  });

  it('allows normalized manager roles to use league admin settings', () => {
    const leagueTabsSource = [
      'LeagueTabs.tsx',
      'leagueTabPanels.tsx',
      'leagueTabModel.ts',
      'LeagueTabNav.tsx',
      'LeagueDraftTab.tsx',
      'useLeagueTabs.ts',
    ]
      .map((name) => readFileSync(join(process.cwd(), 'src/components/league', name), 'utf8'))
      .join('\n');

    expect(leagueTabsSource).toContain(
      'const isLeagueOwner = Boolean(currentUserId) && currentUserId === league.ownerId;'
    );
    expect(leagueTabsSource).toContain(
      "isLeagueOwner || currentMember?.role === 'owner' || currentMember?.role === 'manager';"
    );
    expect(leagueTabsSource).not.toContain(
      "members.find((m) => m.userId === currentUserId)?.role === 'owner'"
    );
  });
});
