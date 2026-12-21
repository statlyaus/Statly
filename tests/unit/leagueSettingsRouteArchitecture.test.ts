import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('league settings route architecture', () => {
  const readRoute = () =>
    readFileSync(join(process.cwd(), 'src/app/api/leagues/[id]/settings/route.ts'), 'utf8');
  const readService = () =>
    readFileSync(join(process.cwd(), 'src/server/leagues/leagueSettingsService.ts'), 'utf8');

  it('authorizes active members for reads and commissioners for writes before delegating to the service', () => {
    const route = readRoute();

    expect(route).toContain("import { getAuthenticatedUserId } from '@/lib/serverAuth'");
    expect(route).toContain(
      "import { getLeagueMembershipAccess } from '@/server/leagues/membership'"
    );
    expect(route).toContain('authorizeLeagueSettingsRead(request, id)');
    expect(route).toContain('authorizeLeagueSettingsWrite(request, id)');
    expect(route).toContain('const userId = await getAuthenticatedUserId(request);');
    expect(route).toContain('const access = await getLeagueMembershipAccess(leagueId, userId);');
    expect(route).toContain('if (!access.isMember)');
    expect(route).toContain('if (!access.canManage)');
    expect(route).not.toContain('isLeagueManagerRole(membership.data?.role)');
    expect(route).not.toContain("from '@/lib/prisma'");
    expect(route.indexOf('authorizeLeagueSettingsRead(request, id)')).toBeLessThan(
      route.indexOf('getLeagueSettings(id)')
    );
    expect(route.indexOf('authorizeLeagueSettingsWrite(request, id)')).toBeLessThan(
      route.indexOf('const body = (await request.json()) as Record<string, unknown>;')
    );
    expect(route.indexOf('authorizeLeagueSettingsWrite(request, id)')).toBeLessThan(
      route.indexOf('updateLeagueSettings({')
    );
  });

  it('normalizes league settings through the complete fantasy category registry', () => {
    const service = readService();

    expect(service).toContain('REAL_DATA_NINE_CATEGORY_PRESET');
    expect(service).toContain('normalizeFantasyCategoryKeys');
    expect(service).toContain("scoringFormat: 'nine-category'");
    expect(service).toContain('normalizeLeagueCategories(prismaLeague.categoriesJson)');
    expect(service).not.toContain('REAL_DATA_CATEGORY_KEYS');
    expect(service).toContain('categoriesJson: categories');
    expect(service).toContain('scoringMode');
    expect(service).toContain('fixtureGenerationMode');
    expect(service).toContain('lineupSlotsJson');
    expect(service).toContain('categoryDirectionsJson');
    expect(service).toContain(
      'normalizeCategoryDirections(categories, prismaLeague.settings.categoryDirectionsJson)'
    );
    expect(service).toContain('scoringSettingsLockedAt');
  });

  it('persists the durable commissioner settings fields', () => {
    const service = readService();

    expect(service).toContain('positionLimitsJson: positionLimits');
    expect(service).toContain("pickOrder: pickOrder === 'manual' ? 'MANUAL' : 'RANDOM'");
    expect(service).toContain('rosterSize: getRosterSizeFromPositionLimits(positionLimits)');
    expect(service).toContain('benchSize: getBenchSizeFromPositionLimits(positionLimits)');
    expect(service).toContain('waiverRule');
    expect(service).toContain('maxTeams: maxTeams ?? prismaLeague.settings.maxTeams');
    expect(service).toContain('lineupSlotsJson: lineupSlots');
    expect(service).toContain('fixtureGenerationMode');
    expect(service).toContain('categoryDirectionsJson: categoryDirections');
    expect(service).toContain("code: 'SCORING_SETTINGS_LOCKED'");
    expect(service).toContain("code: 'DRAFT_STRUCTURE_LOCKED'");
  });

  it('re-checks the scoring lock for a No Losers change inside the settings write', () => {
    const service = readService();
    const transaction = service.slice(service.indexOf('const saved = await prisma.$transaction'));

    expect(transaction).toContain(
      '(scoringSettingsChanged || noLosersChanged) && currentLocks.scoring'
    );
  });

  it('converges the draft setup after Prisma settings updates', () => {
    const service = readService();

    expect(service).toContain(
      "import { ensureLeagueDraftSetupConverged } from '@/server/draft/services/DraftSetupConvergenceService'"
    );
    expect(service).toContain('await ensureLeagueDraftSetupConverged({');
    expect(service.indexOf('const saved = await prisma.$transaction')).toBeLessThan(
      service.indexOf('await ensureLeagueDraftSetupConverged({')
    );
    expect(service.indexOf('await ensureLeagueDraftSetupConverged({')).toBeLessThan(
      service.indexOf('const updatedLeague = await prisma.league.findUnique')
    );
  });

  it('keeps league settings Prisma-only with no Firestore fallback', () => {
    for (const source of [readRoute(), readService()]) {
      expect(source).not.toContain('adminDb');
      expect(source).not.toContain("collection('leagues')");
    }
  });

  it('requires persisted league identity instead of a magic local fixture', () => {
    for (const source of [readRoute(), readService()]) {
      expect(source).not.toContain('test-league-id');
      expect(source).not.toContain('toTestLeagueSettingsResponse');
    }
  });
});
