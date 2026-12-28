import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLeagueMembershipAccess: vi.fn(),
  findSlots: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { api: {} },
  withRateLimit: () => async () => ({ success: true }),
}));
vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: mocks.getLeagueMembershipAccess,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { leagueMigrationSlot: { findMany: mocks.findSlots } },
}));

import { GET } from './route';

const get = () =>
  GET(new NextRequest('http://localhost/api/leagues/league-1/migration-slots'), {
    params: Promise.resolve({ id: 'league-1' }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findSlots.mockResolvedValue([{ id: 'slot-1', teamName: 'Old Boys', status: 'UNCLAIMED' }]);
});

it("lists the league's own slots for an active member", async () => {
  mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: true, memberId: 'member-1' });

  const response = await get();

  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toMatchObject({ data: { slots: [{ id: 'slot-1' }] } });
  expect(mocks.findSlots.mock.calls[0]?.[0].where).toMatchObject({ leagueId: 'league-1' });
});

it('answers 404 without reading slots for anyone who is not an active member', async () => {
  mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: false, canManage: false });

  expect((await get()).status).toBe(404);
  expect(mocks.findSlots).not.toHaveBeenCalled();
});
