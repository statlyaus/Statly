import type { NextRequest } from 'next/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
}));

const membershipMocks = vi.hoisted(() => ({
  getLeagueMembershipAccess: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: authMocks.getAuthenticatedUserId,
}));

vi.mock('../../src/lib/serverAuth', () => ({
  getAuthenticatedUserId: authMocks.getAuthenticatedUserId,
}));

vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: membershipMocks.getLeagueMembershipAccess,
}));

vi.mock('../../src/server/leagues/membership', () => ({
  getLeagueMembershipAccess: membershipMocks.getLeagueMembershipAccess,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {},
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: {},
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('../../src/lib/logger', () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('team actions route architecture', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('rejects anonymous actions before Prisma work', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(null);

    const { POST } = await import('../../src/app/api/leagues/[id]/actions/[userId]/route');
    const response = await POST(
      jsonRequest('/api/leagues/league-1/actions/user-1', {
        actionType: 'DROP_PLAYER',
        details: { playerId: 'player-1' },
      }),
      { params: Promise.resolve({ id: 'league-1', userId: 'user-1' }) }
    );

    expect(response!.status).toBe(401);
    expect(membershipMocks.getLeagueMembershipAccess).not.toHaveBeenCalled();
  });

  it('rejects URL user impersonation before Prisma work', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue('signed-in-user');

    const { POST } = await import('../../src/app/api/leagues/[id]/actions/[userId]/route');
    const response = await POST(
      jsonRequest('/api/leagues/league-1/actions/other-user', {
        actionType: 'DROP_PLAYER',
        details: {},
      }),
      { params: Promise.resolve({ id: 'league-1', userId: 'other-user' }) }
    );

    expect(response!.status).toBe(403);
    expect(membershipMocks.getLeagueMembershipAccess).not.toHaveBeenCalled();
  });

  it.each([
    ['WAIVER_CLAIM', { playerId: 'p-1', dropPlayerId: 'p-2' }],
    ['TRADE_PROPOSAL', { offeredPlayers: ['p-1'], requestedPlayers: ['p-2'] }],
  ])(
    'rejects %s so claims and trades only enter through their own services',
    async (actionType, details) => {
      authMocks.getAuthenticatedUserId.mockResolvedValue('user-1');
      membershipMocks.getLeagueMembershipAccess.mockResolvedValue({
        isMember: true,
        memberId: 'member-1',
      });

      const { POST } = await import('../../src/app/api/leagues/[id]/actions/[userId]/route');
      const response = await POST(
        jsonRequest('/api/leagues/league-1/actions/user-1', {
          actionType,
          details,
          targetMemberId: 'member-2',
        }),
        { params: Promise.resolve({ id: 'league-1', userId: 'user-1' }) }
      );

      // Prisma is an empty object here, so any read or write would surface as a 500.
      expect(response!.status).toBe(400);
      await expect(response!.json()).resolves.toMatchObject({
        error: { message: 'Only DROP_PLAYER actions are accepted here' },
      });
    }
  );

  it('rejects non-object action details without silently replacing the payload', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    membershipMocks.getLeagueMembershipAccess.mockResolvedValue({
      isMember: true,
      memberId: 'member-1',
    });

    const { POST } = await import('../../src/app/api/leagues/[id]/actions/[userId]/route');
    const response = await POST(
      jsonRequest('/api/leagues/league-1/actions/user-1', {
        actionType: 'DROP_PLAYER',
        details: 'unexpected-details',
      }),
      { params: Promise.resolve({ id: 'league-1', userId: 'user-1' }) }
    );

    expect(response!.status).toBe(400);
    await expect(response!.json()).resolves.toMatchObject({
      error: { message: 'Action details must be an object' },
    });
  });

  it('canonicalizes scalar and trade-array player references before persistence', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/app/api/leagues/[id]/actions/[userId]/route.ts'),
      'utf8'
    );

    expect(source).toContain("const scalarKeys = ['playerId', 'dropPlayerId']");
    expect(source).toContain("const arrayKeys = ['offeredPlayers', 'requestedPlayers']");
    expect(source).toContain('resolveCanonicalPlayerIds(requestedPlayerIds)');
    expect(source).not.toContain('ensureRosterTables');
  });
});

function jsonRequest(path: string, body: unknown): NextRequest {
  return new Request(`https://statly.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as NextRequest;
}
