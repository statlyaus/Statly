import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  findLeague: vi.fn(),
  findMember: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.getAuthenticatedUserId }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: { findUnique: mocks.findLeague },
    leagueMember: { findFirst: mocks.findMember },
  },
}));

import { GET } from './route';

const get = (memberId = 'member-2') =>
  GET(new NextRequest(`http://localhost/api/leagues/league-1/teams/${memberId}`), {
    params: Promise.resolve({ id: 'league-1', memberId }),
  });

const team = {
  id: 'member-2',
  teamName: 'Rival Rovers',
  teamLogoUrl: null,
  teamLogoPositionX: null,
  teamLogoPositionY: null,
  teamLogoZoom: null,
  isActive: true,
  status: 'active',
  rosterPlayers: [
    { player: { id: 'player-1', name: 'Archie Abbott', club: 'Adelaide', position: 'DEF' } },
  ],
};

describe('GET /api/leagues/[id]/teams/[memberId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.findLeague.mockResolvedValue({
      ownerId: 'owner',
      members: [
        {
          id: 'member-1',
          role: 'member',
          isActive: true,
          status: 'active',
          isCoCommissioner: false,
        },
      ],
    });
    mocks.findMember.mockResolvedValue(team);
  });

  it('refuses a signed-out caller and a coach outside the league before reading the team', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValueOnce(null);
    expect((await get()).status).toBe(401);

    mocks.findLeague.mockResolvedValueOnce({ ownerId: 'owner', members: [] });
    expect((await get()).status).toBe(403);
    expect(mocks.findMember).not.toHaveBeenCalled();
  });

  it('answers 404 for a team outside this league or one that has left it', async () => {
    mocks.findMember.mockResolvedValueOnce(null);
    expect((await get('member-of-another-league')).status).toBe(404);
    expect(mocks.findMember).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'member-of-another-league', leagueId: 'league-1' } })
    );

    mocks.findMember.mockResolvedValueOnce({ ...team, isActive: false });
    expect((await get()).status).toBe(404);
  });

  it('returns the roster to a league member, uncached, and says whose team it is', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: {
        memberId: 'member-2',
        teamName: 'Rival Rovers',
        teamLogoUrl: null,
        isYours: false,
        players: [{ id: 'player-1', name: 'Archie Abbott', club: 'Adelaide', position: 'DEF' }],
      },
    });

    mocks.findMember.mockResolvedValueOnce({ ...team, id: 'member-1' });
    await expect((await get('member-1')).json()).resolves.toMatchObject({
      data: { isYours: true },
    });
  });

  it('answers 500 with words for the coach when the read fails', async () => {
    mocks.findMember.mockRejectedValueOnce(new Error('connection lost'));
    const response = await get();
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ success: false });
  });
});
