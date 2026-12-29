// cspell:words Boak Bontempelli Daicos
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetAuthenticatedUserId = vi.fn();
const mockGetLeagueKeepers = vi.fn();
const mockSaveTeamKeepers = vi.fn();
const mockImportPriorRosters = vi.fn();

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
    importPriorRosters: (...args: unknown[]) => mockImportPriorRosters(...args),
  };
});

import { GET, POST, PUT } from '@/app/api/leagues/[id]/keepers/route';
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

  it('returns active season keeper state on GET and forwards includePool=1', async () => {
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

    const req = new NextRequest('http://localhost/api/leagues/l1/keepers?includePool=1');
    const res = await GET(req, { params: Promise.resolve({ id: 'l1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.keeperCount).toBe(3);
    expect(mockGetLeagueKeepers).toHaveBeenCalledWith({
      leagueId: 'l1',
      userId: 'user-1',
      includePool: true,
    });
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

  it('validates and forwards POST prior-roster imports to importPriorRosters', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    mockImportPriorRosters.mockResolvedValue({
      leagueId: 'l1',
      seasonId: 's1',
      keeperCount: 2,
      hasPriorSeasonRoster: true,
      teams: [],
    });

    const req = new NextRequest('http://localhost/api/leagues/l1/keepers', {
      method: 'POST',
      body: JSON.stringify({
        applyAsKeepers: true,
        rosters: [
          { memberId: 'm1', playerIds: ['p1', 'p2'] },
          { memberId: 'm2', playerIds: ['p3'] },
        ],
      }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'l1' }) });
    expect(res.status).toBe(200);
    expect(mockImportPriorRosters).toHaveBeenCalledWith({
      leagueId: 'l1',
      userId: 'user-1',
      applyAsKeepers: true,
      rosters: [
        { memberId: 'm1', playerIds: ['p1', 'p2'] },
        { memberId: 'm2', playerIds: ['p3'] },
      ],
    });

    mockImportPriorRosters.mockRejectedValueOnce(
      new KeeperCommandError(
        'FORBIDDEN',
        'Only the commissioner can import prior-season rosters.',
        403
      )
    );
    const forbiddenReq = new NextRequest('http://localhost/api/leagues/l1/keepers', {
      method: 'POST',
      body: JSON.stringify({
        rosters: [{ memberId: 'm1', playerIds: ['p1'] }],
      }),
    });
    const forbiddenRes = await POST(forbiddenReq, { params: Promise.resolve({ id: 'l1' }) });
    expect(forbiddenRes.status).toBe(403);
  });

  it('accepts migrationSlotId rosters on POST and rejects entries with both or neither target ID', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    mockImportPriorRosters.mockResolvedValue({
      leagueId: 'l1',
      seasonId: 's1',
      keeperCount: 2,
      hasPriorSeasonRoster: true,
      teams: [],
      unclaimedSlots: [
        { migrationSlotId: 'slot-1', teamName: 'Spoon Collectors', eligibleCount: 1 },
      ],
    });

    const slotReq = new NextRequest('http://localhost/api/leagues/l1/keepers', {
      method: 'POST',
      body: JSON.stringify({
        rosters: [{ migrationSlotId: 'slot-1', playerIds: ['p1'] }],
      }),
    });
    const slotRes = await POST(slotReq, { params: Promise.resolve({ id: 'l1' }) });
    expect(slotRes.status).toBe(200);
    expect(mockImportPriorRosters).toHaveBeenCalledWith({
      leagueId: 'l1',
      userId: 'user-1',
      applyAsKeepers: undefined,
      rosters: [{ migrationSlotId: 'slot-1', playerIds: ['p1'] }],
    });

    const invalidBothReq = new NextRequest('http://localhost/api/leagues/l1/keepers', {
      method: 'POST',
      body: JSON.stringify({
        rosters: [{ memberId: 'm1', migrationSlotId: 'slot-1', playerIds: ['p1'] }],
      }),
    });
    const invalidBothRes = await POST(invalidBothReq, { params: Promise.resolve({ id: 'l1' }) });
    expect(invalidBothRes.status).toBe(400);

    const invalidNeitherReq = new NextRequest('http://localhost/api/leagues/l1/keepers', {
      method: 'POST',
      body: JSON.stringify({
        rosters: [{ playerIds: ['p1'] }],
      }),
    });
    const invalidNeitherRes = await POST(invalidNeitherReq, {
      params: Promise.resolve({ id: 'l1' }),
    });
    expect(invalidNeitherRes.status).toBe(400);
  });
});
