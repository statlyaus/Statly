import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
}));

const leagueMembershipMocks = vi.hoisted(() => ({
  verifyLeagueMembership: vi.fn(),
}));

const leagueAccessMocks = vi.hoisted(() => ({
  getLeagueMembershipAccess: vi.fn(),
}));

const prismaMocks = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  league: {
    findUnique: vi.fn(),
  },
  leagueMember: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  leagueRosterPlayer: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
  },
  player: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
  },
  playerExternalIdentity: {
    findUnique: vi.fn(),
  },
  waiverPriority: {
    findMany: vi.fn(),
    createMany: vi.fn(),
    updateMany: vi.fn(),
  },
  pick: {
    groupBy: vi.fn(),
  },
  teamAction: {
    create: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
  draft: {
    findFirst: vi.fn(),
  },
}));

const firestoreMocks = vi.hoisted(() => {
  const playerDocs = new Map<string, { name: string; team: string; position: string }>([
    ['drafted-player', { name: 'Drafted Player', team: 'CARL', position: 'MID' }],
    ['free-player', { name: 'Free Player', team: 'SYD', position: 'FWD' }],
  ]);

  const makeQuery = (docs: Array<{ id: string; data: Record<string, unknown> }>) => {
    const query = {
      where: vi.fn(() => query),
      orderBy: vi.fn(() => query),
      startAfter: vi.fn(() => query),
      limit: vi.fn(() => query),
      get: vi.fn().mockResolvedValue({
        docs: docs.map((doc) => ({
          id: doc.id,
          data: () => doc.data,
        })),
        empty: docs.length === 0,
      }),
    };
    return query;
  };

  const availablePlayersQuery = makeQuery([
    { id: 'drafted-player', data: { available: true } },
    { id: 'free-player', data: { available: true } },
  ]);

  const emptyQuery = makeQuery([]);
  const ownershipDoc = { exists: false, data: () => undefined };

  const collection = vi.fn((collectionPath: string) => {
    if (collectionPath === 'leagues') {
      return {
        doc: vi.fn((leagueId: string) => ({
          collection: vi.fn((subcollection: string) => {
            if (subcollection === 'availablePlayers') return availablePlayersQuery;
            return emptyQuery;
          }),
          path: `leagues/${leagueId}`,
        })),
      };
    }

    if (collectionPath === 'players') {
      return {
        doc: vi.fn((playerId: string) => ({
          id: playerId,
          path: `players/${playerId}`,
        })),
      };
    }

    if (collectionPath.endsWith('/rosters')) return emptyQuery;
    if (collectionPath.endsWith('/waivers')) {
      return {
        doc: vi.fn((claimId?: string) => ({
          id: claimId ?? 'claim-1',
          path: `${collectionPath}/${claimId ?? 'claim-1'}`,
          set: vi.fn().mockResolvedValue(undefined),
          update: vi.fn().mockResolvedValue(undefined),
        })),
      };
    }
    if (collectionPath.endsWith('/activity')) {
      return {
        doc: vi.fn(() => ({
          path: `${collectionPath}/activity-1`,
          set: vi.fn().mockResolvedValue(undefined),
        })),
      };
    }

    return emptyQuery;
  });

  const doc = vi.fn((path: string) => ({
    path,
    get: vi.fn().mockResolvedValue(ownershipDoc),
  }));

  return {
    availablePlayersQuery,
    emptyQuery,
    runTransaction: vi.fn(),
    adminDb: {
      collection,
      doc,
      getAll: vi.fn(async (...refs: Array<{ id: string }>) =>
        refs.map((ref) => ({
          id: ref.id,
          exists: playerDocs.has(ref.id),
          data: () => playerDocs.get(ref.id),
        }))
      ),
      runTransaction: vi.fn(),
    },
  };
});

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: authMocks.getAuthenticatedUserId,
}));

vi.mock('../../src/lib/serverAuth', () => ({
  getAuthenticatedUserId: authMocks.getAuthenticatedUserId,
}));

vi.mock('@/lib/leagueMembership', () => ({
  verifyLeagueMembership: leagueMembershipMocks.verifyLeagueMembership,
}));

vi.mock('../../src/lib/leagueMembership', () => ({
  verifyLeagueMembership: leagueMembershipMocks.verifyLeagueMembership,
}));

vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: leagueAccessMocks.getLeagueMembershipAccess,
}));

vi.mock('../../src/server/leagues/membership', () => ({
  getLeagueMembershipAccess: leagueAccessMocks.getLeagueMembershipAccess,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMocks,
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: prismaMocks,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: firestoreMocks.adminDb,
}));

vi.mock('../../src/lib/firebaseAdmin', () => ({
  adminDb: firestoreMocks.adminDb,
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    apiError: vi.fn(),
    apiRequest: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
  withTiming: vi.fn((_label: string, work: () => unknown) => work()),
}));

vi.mock('../../src/lib/logger', () => ({
  logger: {
    apiError: vi.fn(),
    apiRequest: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
  withTiming: vi.fn((_label: string, work: () => unknown) => work()),
}));

vi.mock('@/lib/metrics', () => ({
  withMetrics: (handler: unknown) => handler,
}));

vi.mock('../../src/lib/metrics', () => ({
  withMetrics: (handler: unknown) => handler,
}));

describe('league free-agent availability uses Prisma ownership as canonical', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    prismaMocks.draft.findFirst.mockResolvedValue({ status: 'COMPLETED' });

    firestoreMocks.emptyQuery.where.mockImplementation(() => firestoreMocks.emptyQuery);
    firestoreMocks.emptyQuery.orderBy.mockImplementation(() => firestoreMocks.emptyQuery);
    firestoreMocks.emptyQuery.startAfter.mockImplementation(() => firestoreMocks.emptyQuery);
    firestoreMocks.emptyQuery.limit.mockImplementation(() => firestoreMocks.emptyQuery);
    firestoreMocks.emptyQuery.get.mockResolvedValue({ docs: [], empty: true });
    firestoreMocks.availablePlayersQuery.where.mockImplementation(
      () => firestoreMocks.availablePlayersQuery
    );
    firestoreMocks.availablePlayersQuery.orderBy.mockImplementation(
      () => firestoreMocks.availablePlayersQuery
    );
    firestoreMocks.availablePlayersQuery.startAfter.mockImplementation(
      () => firestoreMocks.availablePlayersQuery
    );
    firestoreMocks.availablePlayersQuery.limit.mockImplementation(
      () => firestoreMocks.availablePlayersQuery
    );
    firestoreMocks.availablePlayersQuery.get.mockResolvedValue({
      docs: [
        { id: 'drafted-player', data: () => ({ available: true }) },
        { id: 'free-player', data: () => ({ available: true }) },
      ],
      empty: false,
    });

    authMocks.getAuthenticatedUserId.mockResolvedValue('statly-dev-tester');
    leagueMembershipMocks.verifyLeagueMembership.mockResolvedValue({ isMember: true });
    leagueAccessMocks.getLeagueMembershipAccess.mockResolvedValue({
      leagueId: 'league-1',
      userId: 'statly-dev-tester',
      memberId: 'member-1',
      role: 'OWNER',
      isMember: true,
      canManage: true,
    });

    prismaMocks.league.findUnique.mockResolvedValue({
      id: 'league-1',
      activeSeasonId: 'season-1',
      settings: { waiverRule: 'ROLLING', faabBudget: null, rosterSize: 18, benchSize: 4 },
    });
    prismaMocks.leagueRosterPlayer.count.mockResolvedValue(0);
    prismaMocks.leagueMember.findFirst.mockResolvedValue({
      id: 'member-1',
      userId: 'statly-dev-tester',
      isActive: true,
      status: 'ACTIVE',
    });
    prismaMocks.leagueMember.findMany.mockResolvedValue([
      { id: 'member-1', userId: 'statly-dev-tester', draftSlot: 1, joinedAt: new Date() },
    ]);
    prismaMocks.leagueRosterPlayer.findMany.mockResolvedValue([
      { playerId: 'drafted-player', memberId: 'member-1' },
    ]);
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue({
      playerId: 'drafted-player',
      memberId: 'member-1',
    });
    prismaMocks.player.findMany.mockResolvedValue([
      { id: 'free-player', name: 'Free Player', club: 'SYD', position: 'FWD' },
    ]);
    prismaMocks.player.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve(where.id ? { id: where.id } : null)
    );
    prismaMocks.playerExternalIdentity.findUnique.mockResolvedValue(null);
    prismaMocks.player.count.mockResolvedValue(1);
    prismaMocks.teamAction.create.mockResolvedValue({ id: 'claim-1' });
    prismaMocks.teamAction.update.mockResolvedValue({ id: 'claim-1' });
    prismaMocks.teamAction.findMany.mockResolvedValue([]);
    prismaMocks.$queryRaw.mockResolvedValue([]);
    prismaMocks.$executeRaw.mockResolvedValue(1);
    prismaMocks.waiverPriority.findMany.mockResolvedValue([]);
    prismaMocks.waiverPriority.createMany.mockResolvedValue({ count: 1 });
    prismaMocks.waiverPriority.updateMany.mockResolvedValue({ count: 1 });
    prismaMocks.pick.groupBy.mockResolvedValue([]);
    prismaMocks.$transaction.mockImplementation((work: (client: typeof prismaMocks) => unknown) =>
      work(prismaMocks)
    );
    firestoreMocks.adminDb.runTransaction.mockImplementation(async (work) => {
      const tx = {
        get: vi.fn(async () => ({ exists: false, data: () => undefined })),
        set: vi.fn(),
        update: vi.fn(),
      };
      return work(tx);
    });
  });

  it('rejects waiver claims for Prisma-owned drafted players before Firestore ownership checks', async () => {
    prismaMocks.player.findMany.mockResolvedValue([
      { id: 'drafted-player', name: 'Drafted Player', club: 'CARL', position: 'MID' },
      { id: 'free-player', name: 'Free Player', club: 'SYD', position: 'FWD' },
    ]);
    const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');

    const response = await POST(
      jsonRequest('/api/leagues/league-1/waivers/submit', {
        teamId: 'member-1',
        playerId: 'drafted-player',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toBe('Player already owned');
    expect(prismaMocks.leagueRosterPlayer.findFirst).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', playerId: { in: ['drafted-player'] } },
      select: { playerId: true, memberId: true },
    });
    expect(firestoreMocks.adminDb.runTransaction).not.toHaveBeenCalled();
  });

  it.each([
    ['names the day a stored claim is decided', false],
    ['still confirms a stored claim when its day cannot be read', true],
  ])('%s', async (_, readFails) => {
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue(null);
    prismaMocks.teamAction.findMany.mockImplementation(
      async ({ select }: { select?: Record<string, boolean> }) => {
        const readsDecisionDays = Object.keys(select ?? {}).join() === 'details,processingAt';
        if (!readsDecisionDays) return [];
        if (readFails) throw new Error('down');
        return [
          { details: { playerId: 'free-player' }, processingAt: new Date('2099-12-25T18:00:00Z') },
        ];
      }
    );

    const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');
    const response = await POST(
      jsonRequest('/api/leagues/league-1/waivers/submit', {
        teamId: 'member-1',
        playerId: 'free-player',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.settlesAt).toBe(readFails ? undefined : '2099-12-25T19:00:00.000Z');
  });

  it('allows waiver claims for undrafted players after Prisma confirms they are unowned', async () => {
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue(null);

    const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');

    const response = await POST(
      jsonRequest('/api/leagues/league-1/waivers/submit', {
        teamId: 'member-1',
        playerId: 'free-player',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toEqual({
      id: 'claim-1',
      playerId: 'free-player',
      processingAt: expect.any(String),
    });
    expect(prismaMocks.teamAction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          leagueId: 'league-1',
          memberId: 'member-1',
          actionType: 'WAIVER_CLAIM',
        }),
      })
    );
  });

  it('accepts a claim on a player still inside a drop waiver period', async () => {
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue(null);
    // A waiver-only player: free-agent Add refuses him, so a claim must be how he is won.
    prismaMocks.teamAction.findMany.mockResolvedValue([
      {
        leagueId: 'league-1',
        actionType: 'DROP_PLAYER',
        status: 'PENDING',
        details: { playerId: 'free-player' },
        processingAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
      },
    ]);

    const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');
    const response = await POST(
      jsonRequest('/api/leagues/league-1/waivers/submit', {
        teamId: 'member-1',
        playerId: 'free-player',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );

    expect(response.status).toBe(201);
    expect(prismaMocks.teamAction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actionType: 'WAIVER_CLAIM',
          details: expect.objectContaining({ playerId: 'free-player' }),
        }),
      })
    );
  });

  it('refuses a claim on a full roster and bench that drops no one, before storing it', async () => {
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue(null);
    prismaMocks.leagueRosterPlayer.count.mockResolvedValue(22);

    const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');
    const response = await POST(
      jsonRequest('/api/leagues/league-1/waivers/submit', {
        teamId: 'member-1',
        playerId: 'free-player',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: 'Your roster is full: choose a player to drop',
    });
    expect(prismaMocks.teamAction.create).not.toHaveBeenCalled();
  });

  it('accepts a claim Prisma allows even when the Firestore ownership projection says owned', async () => {
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue(null);
    // A stale projection: an ownership document and a roster that still list the player.
    const defaultDoc = firestoreMocks.adminDb.doc.getMockImplementation();
    firestoreMocks.adminDb.doc.mockImplementation((path: string) => ({
      path,
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ memberId: 'member-2' }) }),
    }));
    firestoreMocks.emptyQuery.get.mockResolvedValue({
      docs: [{ id: 'stale-roster', data: () => ({ playerIds: ['free-player'] }) }],
      empty: false,
    });

    try {
      const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');
      const response = await POST(
        jsonRequest('/api/leagues/league-1/waivers/submit', {
          teamId: 'member-1',
          playerId: 'free-player',
        }),
        { params: Promise.resolve({ id: 'league-1' }) }
      );

      expect(response.status).toBe(201);
    } finally {
      firestoreMocks.adminDb.doc.mockImplementation(defaultDoc!);
    }
  });

  it('submits a retired player alias against its canonical player', async () => {
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue(null);
    prismaMocks.player.findMany.mockResolvedValue([
      { id: 'free-player', name: 'Free Player', club: 'SYD', position: 'FWD' },
    ]);
    prismaMocks.playerExternalIdentity.findUnique.mockResolvedValue({ playerId: 'free-player' });

    const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');
    const response = await POST(
      jsonRequest('/api/leagues/league-1/waivers/submit', {
        teamId: 'member-1',
        playerId: 'retired-free-player',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );

    expect(response.status).toBe(201);
    expect(prismaMocks.leagueRosterPlayer.findFirst).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        playerId: { in: ['retired-free-player', 'free-player'] },
      },
      select: { playerId: true, memberId: true },
    });
    expect(prismaMocks.teamAction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          details: expect.objectContaining({ playerId: 'free-player' }),
        }),
      })
    );
  });

  it('fails closed when the canonical Prisma ownership pre-check fails', async () => {
    prismaMocks.leagueRosterPlayer.findFirst.mockRejectedValue(new Error('prisma unavailable'));

    const { POST } = await import('../../src/app/api/leagues/[id]/waivers/submit/route');

    const response = await POST(
      jsonRequest('/api/leagues/league-1/waivers/submit', {
        teamId: 'member-1',
        playerId: 'free-player',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({ error: 'Internal Server Error' });
    expect(prismaMocks.teamAction.create).not.toHaveBeenCalled();
    expect(firestoreMocks.adminDb.runTransaction).not.toHaveBeenCalled();
  });
});

function jsonRequest(path: string, body: unknown): NextRequest {
  return new Request(`https://statly.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as NextRequest;
}
