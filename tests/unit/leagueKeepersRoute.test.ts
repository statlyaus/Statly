import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetAuthenticatedUserId = vi.fn();
const mockGetLeagueKeepers = vi.fn();
const mockSaveTeamKeepers = vi.fn();

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: (...args: unknown[]) => mockGetAuthenticatedUserId(...args),
}));

vi.mock('@/server/leagues/keeperCommands', async () => {
  const actual = await vi.importActual<typeof import('@/server/leagues/keeperCommands')>(
    '@/server/leagues/keeperCommands'
  );
  return {
    ...actual,
    getLeagueKeepers: (...args: unknown[]) => mockGetLeagueKeepers(...args),
    saveTeamKeepers: (...args: unknown[]) => mockSaveTeamKeepers(...args),
  };
});

import { GET, PUT } from '@/app/api/leagues/[id]/keepers/route';
import { KeeperCommandError } from '@/server/leagues/keeperCommands';

describe('/api/leagues/[id]/keepers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue(null);
    const req = new NextRequest('http://localhost/api/leagues/l1/keepers');
    const res = await GET(req, { params: Promise.resolve({ id: 'l1' }) });
    expect(res.status).toBe(401);
  });

  it('returns active season keeper state on GET', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    mockGetLeagueKeepers.mockResolvedValue({
      leagueId: 'l1',
      seasonId: 's2',
      keeperCount: 3,
      keeperLockAt: null,
      timeZone: 'Australia/Melbourne',
      draftStarted: false,
      deadlinePassed: false,
      canManage: true,
      viewerMemberId: 'm1',
      viewerIsBloodsucker: false,
      hasPriorSeasonRoster: true,
      teams: [],
    });

    const req = new NextRequest('http://localhost/api/leagues/l1/keepers');
    const res = await GET(req, { params: Promise.resolve({ id: 'l1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.keeperCount).toBe(3);
  });

  it('forwards valid PUT selection to saveTeamKeepers and maps KeeperCommandError codes', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    mockSaveTeamKeepers.mockResolvedValue({
      leagueId: 'l1',
      seasonId: 's2',
      keeperCount: 3,
      teams: [],
    });

    const req = new NextRequest('http://localhost/api/leagues/l1/keepers', {
      method: 'PUT',
      body: JSON.stringify({ memberId: 'm1', playerIds: ['p1', 'p2'] }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: 'l1' }) });
    expect(res.status).toBe(200);
    expect(mockSaveTeamKeepers).toHaveBeenCalledWith({
      leagueId: 'l1',
      userId: 'user-1',
      targetMemberId: 'm1',
      playerIds: ['p1', 'p2'],
    });

    mockSaveTeamKeepers.mockRejectedValueOnce(
      new KeeperCommandError('KEEPERS_LOCKED', 'The keeper lock deadline has passed.', 409)
    );
    const lockedReq = new NextRequest('http://localhost/api/leagues/l1/keepers', {
      method: 'PUT',
      body: JSON.stringify({ playerIds: ['p1'] }),
    });
    const lockedRes = await PUT(lockedReq, { params: Promise.resolve({ id: 'l1' }) });
    const lockedJson = await lockedRes.json();
    expect(lockedRes.status).toBe(409);
    expect(lockedJson.code).toBe('KEEPERS_LOCKED');
  });
});
