import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  getLeagueMembershipAccess: vi.fn(),
  findLeague: vi.fn(),
  updateLeagueSettings: vi.fn(),
  publishCompetition: vi.fn(),
  setCompetitionRoundFallbackDeadline: vi.fn(),
  saveCompetitionFixture: vi.fn(),
  deleteCompetitionFixture: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: { findUnique: mocks.findLeague },
    leagueSettings: {
      update: mocks.updateLeagueSettings,
      updateMany: mocks.updateLeagueSettings,
    },
  },
}));

vi.mock('@/server/leagues/competitionService', () => ({
  publishCompetition: mocks.publishCompetition,
  setCompetitionRoundFallbackDeadline: mocks.setCompetitionRoundFallbackDeadline,
  saveCompetitionFixture: mocks.saveCompetitionFixture,
  deleteCompetitionFixture: mocks.deleteCompetitionFixture,
}));

vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: mocks.getLeagueMembershipAccess,
}));

vi.mock('@/server/leagues/matchupReadModel', () => ({ loadLeagueMatchupReadModel: vi.fn() }));

import { GET, PATCH, POST, PUT } from '@/app/api/leagues/[id]/competition/route';
import { GET as GET_MATCHUPS, POST as POST_MATCHUPS } from '@/app/api/leagues/[id]/matchups/route';

const UNCONFIRMED_CHANGE =
  'We cannot confirm your change was saved. Reload the page to check, then try again.';

function readRepoFile(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

function requireResponse(response: Response | undefined): Response {
  if (!response) throw new Error('Expected the route handler to return a response.');
  return response;
}

describe('league matchup API route architecture', () => {
  beforeEach(() => {
    mocks.getAuthenticatedUserId.mockReset().mockResolvedValue('owner-user');
    mocks.getLeagueMembershipAccess
      .mockReset()
      .mockResolvedValue({ isMember: true, memberId: 'member-1', canManage: true });
    mocks.findLeague.mockReset().mockResolvedValue({
      ownerId: 'owner-user',
      categoriesJson: ['goals'],
      settings: {
        id: 'settings-1',
        competitionStatus: 'PUBLISHED',
        competitionRulesJson: {},
        competitionRulesVersion: 1,
      },
    });
    mocks.updateLeagueSettings.mockReset().mockResolvedValue({ count: 1 });
    mocks.publishCompetition.mockReset();
    mocks.setCompetitionRoundFallbackDeadline.mockReset();
    mocks.saveCompetitionFixture.mockReset();
    mocks.deleteCompetitionFixture.mockReset();
  });

  it('keeps routes league-scoped, authorization-gated, and service-backed', () => {
    const matchupsRoute = readRepoFile('src/app/api/leagues/[id]/matchups/route.ts');
    const recalcRoute = readRepoFile(
      'src/app/api/leagues/[id]/matchups/[round]/recalculate/route.ts'
    );
    const lineupRoute = readRepoFile('src/app/api/leagues/[id]/lineups/[round]/route.ts');
    const competitionRoute = readRepoFile('src/app/api/leagues/[id]/competition/route.ts');

    expect(matchupsRoute).toContain('getAuthenticatedUserId');
    expect(matchupsRoute).toContain('getLeagueMembershipAccess');
    expect(matchupsRoute).toContain('loadLeagueMatchupReadModel');
    expect(matchupsRoute).toContain('userId');
    expect(matchupsRoute).not.toContain('generateLeagueFixtures');
    expect(matchupsRoute).toContain('Fixtures are published from Competition rules');
    expect(matchupsRoute).toContain('edit it under Fixtures in Competition rules');
    expect(matchupsRoute).not.toContain('publish a new fixture version');
    expect(matchupsRoute).toContain('export async function GET');
    expect(matchupsRoute).toContain('export async function POST');

    expect(recalcRoute).toContain('getAuthenticatedUserId');
    expect(recalcRoute).toContain('getLeagueMembershipAccess');
    expect(recalcRoute).toContain('recalculateLeagueRoundMatchups');
    expect(recalcRoute).not.toContain('scoreHeadToHeadCategories;');
    expect(recalcRoute).not.toContain('calculateStandingsRows;');

    expect(lineupRoute).toContain('getAuthenticatedUserId');
    expect(lineupRoute).toContain('getLeagueMembershipAccess');
    expect(lineupRoute).toContain('loadLineupPage');
    const lineupPage = readRepoFile('src/server/leagues/lineupPage.ts');
    expect(lineupPage).toContain('getLeagueMembershipAccess');
    expect(lineupPage).toContain('loadMemberLineup');
    expect(lineupRoute).toContain('saveMemberLineup');
    expect(lineupRoute).not.toContain('requestedPlayers');
    expect(lineupRoute).toContain('export async function GET');
    expect(lineupRoute).toContain('export async function PATCH');

    expect(competitionRoute).toContain('export async function PATCH');
  });

  it.each([
    ['matchups GET', GET_MATCHUPS, 'Matchups did not load. Try again in a few minutes.'],
    [
      'matchups POST',
      POST_MATCHUPS,
      'Your request did not go through. Nothing was saved. Try again in a few minutes.',
    ],
    ['competition GET', GET, 'Competition settings did not load. Try again in a few minutes.'],
    ['competition PUT', PUT, UNCONFIRMED_CHANGE],
    ['competition POST', POST, UNCONFIRMED_CHANGE],
    ['competition PATCH', PATCH, UNCONFIRMED_CHANGE],
  ])('answers %s with a JSON error when the database is down', async (_name, handler, error) => {
    mocks.getLeagueMembershipAccess.mockRejectedValue(new Error("Can't reach database server"));

    const response = requireResponse(
      await handler(new NextRequest('http://localhost/api/leagues/league-1/any'), {
        params: Promise.resolve({ id: 'league-1' }),
      })
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error });
  });

  it('returns 400 for malformed competition mutation JSON without invoking a service', async () => {
    const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });

    const response = requireResponse(
      await PATCH(request, { params: Promise.resolve({ id: 'league-1' }) })
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: 'A valid JSON object is required.',
    });
    expect(mocks.setCompetitionRoundFallbackDeadline).not.toHaveBeenCalled();
  });

  it.each([
    ['a member who cannot manage it', { isMember: true, memberId: 'member-1', canManage: false }],
    ['a non-member', { isMember: false, canManage: false }],
  ])('refuses competition changes from %s', async (_name, access) => {
    mocks.getLeagueMembershipAccess.mockResolvedValue(access);

    for (const [method, handler] of [
      ['PUT', PUT],
      ['POST', POST],
      ['PATCH', PATCH],
    ] as const) {
      const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
        method,
        body: JSON.stringify({ action: 'SAVE_FIXTURE', round: 1, rules: {}, fixture: {} }),
      });
      const response = await handler(request, { params: Promise.resolve({ id: 'league-1' }) });
      expect(requireResponse(response).status).toBe(403);
    }
    expect(mocks.updateLeagueSettings).not.toHaveBeenCalled();
    expect(mocks.publishCompetition).not.toHaveBeenCalled();
    expect(mocks.saveCompetitionFixture).not.toHaveBeenCalled();
  });

  it('dispatches the current save-fixture action contract', async () => {
    mocks.saveCompetitionFixture.mockResolvedValue({
      ok: true,
      fixture: {
        id: 'fixture-1',
        round: 2,
        homeMemberId: 'member-1',
        awayMemberId: 'member-2',
        byeMemberId: null,
      },
    });
    const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'SAVE_FIXTURE',
        round: 2,
        fixture: { homeMemberId: 'member-1', awayMemberId: 'member-2' },
      }),
    });

    const response = requireResponse(
      await PATCH(request, { params: Promise.resolve({ id: 'league-1' }) })
    );

    expect(response.status).toBe(200);
    expect(mocks.saveCompetitionFixture).toHaveBeenCalledWith({
      leagueId: 'league-1',
      round: 2,
      actorMemberId: 'member-1',
      fixture: {
        matchupId: null,
        homeMemberId: 'member-1',
        awayMemberId: 'member-2',
        byeMemberId: null,
      },
    });
  });

  it('returns 400 for a non-object rules payload without saving competition settings', async () => {
    mocks.findLeague.mockResolvedValueOnce({
      ownerId: 'owner-user',
      categoriesJson: ['goals'],
      settings: {
        id: 'settings-1',
        competitionStatus: 'SETUP',
        competitionRulesJson: {},
        competitionRulesVersion: 0,
      },
    });
    const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: '[]',
    });

    const response = requireResponse(
      await PUT(request, { params: Promise.resolve({ id: 'league-1' }) })
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'A valid JSON object is required.' });
    expect(mocks.updateLeagueSettings).not.toHaveBeenCalled();
  });

  it('returns 409 when publishing an already published competition, without resetting it', async () => {
    const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });

    const response = requireResponse(
      await POST(request, { params: Promise.resolve({ id: 'league-1' }) })
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: 'Published competition rules cannot be changed.',
    });
    expect(mocks.publishCompetition).not.toHaveBeenCalled();
  });

  it('returns 409 when the service finds the competition already published', async () => {
    mocks.findLeague.mockResolvedValueOnce({
      ownerId: 'owner-user',
      categoriesJson: ['goals'],
      settings: {
        id: 'settings-1',
        competitionStatus: 'SETUP',
        competitionRulesJson: {},
        competitionRulesVersion: 0,
      },
    });
    mocks.publishCompetition.mockResolvedValueOnce({
      ok: false,
      code: 'COMPETITION_ALREADY_PUBLISHED',
      errors: ['Published competition rules cannot be changed.'],
    });
    const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });

    const response = requireResponse(
      await POST(request, { params: Promise.resolve({ id: 'league-1' }) })
    );

    expect(response.status).toBe(409);
  });

  it('saves competition rules as a JSON object, not a double-encoded string', async () => {
    mocks.findLeague.mockResolvedValueOnce({
      ownerId: 'owner-user',
      categoriesJson: ['goals'],
      settings: {
        id: 'settings-1',
        competitionStatus: 'SETUP',
        competitionRulesJson: {},
        competitionRulesVersion: 0,
      },
    });
    const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rules: { regularSeasonRounds: 14, lockPolicy: 'THURSDAY_7PM_AEST' } }),
    });

    const response = requireResponse(
      await PUT(request, { params: Promise.resolve({ id: 'league-1' }) })
    );

    expect(response.status).toBe(200);
    const stored = mocks.updateLeagueSettings.mock.calls[0]?.[0].data.competitionRulesJson;
    expect(typeof stored).toBe('object');
    expect(stored).toMatchObject({ regularSeasonRounds: 14, lockPolicy: 'THURSDAY_7PM_AEST' });
  });

  it('returns 400 for malformed publish JSON without publishing competition data', async () => {
    mocks.findLeague.mockResolvedValueOnce({
      ownerId: 'owner-user',
      categoriesJson: ['goals'],
      settings: {
        id: 'settings-1',
        competitionStatus: 'SETUP',
        competitionRulesJson: {},
        competitionRulesVersion: 0,
      },
    });
    const request = new NextRequest('http://localhost/api/leagues/league-1/competition', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });

    const response = requireResponse(
      await POST(request, { params: Promise.resolve({ id: 'league-1' }) })
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'A valid JSON object is required.' });
    expect(mocks.publishCompetition).not.toHaveBeenCalled();
  });
});
