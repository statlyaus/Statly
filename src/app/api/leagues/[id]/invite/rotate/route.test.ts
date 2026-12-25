import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAuthenticatedUserIdMock = vi.hoisted(() => vi.fn());
const canManageLeagueMock = vi.hoisted(() => vi.fn());
const leagueUpdateMock = vi.hoisted(() => vi.fn());
const leagueFindUniqueMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: getAuthenticatedUserIdMock,
}));

vi.mock('@/server/leagues/membership', () => ({
  canManageLeague: canManageLeagueMock,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: { findUnique: leagueFindUniqueMock, update: leagueUpdateMock },
  },
}));

import { POST } from './route';

describe('POST /api/leagues/[id]/invite/rotate', () => {
  beforeEach(() => {
    getAuthenticatedUserIdMock.mockReset();
    canManageLeagueMock.mockReset();
    leagueUpdateMock.mockReset();
    leagueFindUniqueMock.mockReset().mockResolvedValue(null);
  });

  it('rejects unauthenticated requests with 401', async () => {
    getAuthenticatedUserIdMock.mockResolvedValue(null);
    const res = await POST(
      new NextRequest('http://localhost/api/leagues/league-1/invite/rotate', { method: 'POST' }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    expect(res.status).toBe(401);
  });

  it('rejects non-commissioners with 403', async () => {
    getAuthenticatedUserIdMock.mockResolvedValue('user-2');
    canManageLeagueMock.mockResolvedValue(false);
    const res = await POST(
      new NextRequest('http://localhost/api/leagues/league-1/invite/rotate', { method: 'POST' }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    expect(res.status).toBe(403);
  });

  it('rotates the invite code for commissioners', async () => {
    getAuthenticatedUserIdMock.mockResolvedValue('user-1');
    canManageLeagueMock.mockResolvedValue(true);
    // The first code belongs to another league, so a second is drawn.
    leagueFindUniqueMock.mockResolvedValueOnce({ id: 'league-9' });

    const res = await POST(
      new NextRequest('http://localhost/api/leagues/league-1/invite/rotate', { method: 'POST' }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { inviteCode: string } };
    expect(body.success).toBe(true);
    expect(body.data.inviteCode).toMatch(/^[A-Z2-9]{8}$/);
    expect(leagueFindUniqueMock).toHaveBeenCalledTimes(2);
    expect(leagueUpdateMock).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'league-1' },
      data: { inviteCode: body.data.inviteCode },
    });
  });
});
