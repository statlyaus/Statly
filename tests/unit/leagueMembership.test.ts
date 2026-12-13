import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminMocks = vi.hoisted(() => ({
  collection: vi.fn(),
  collectionGroup: vi.fn(),
  doc: vi.fn(),
}));

const prismaMocks = vi.hoisted(() => ({
  leagueFindUnique: vi.fn(),
  leagueMemberFindMany: vi.fn(),
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: {
    league: {
      findUnique: prismaMocks.leagueFindUnique,
    },
    leagueMember: {
      findMany: prismaMocks.leagueMemberFindMany,
    },
  },
}));

import {
  getLeagueMembership,
  listActiveLeagueMembers,
  listActiveUserLeagueMemberships,
  verifyLeagueMembership,
} from '../../src/lib/leagueMembership';

describe('leagueMembership architecture helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.leagueFindUnique.mockResolvedValue(null);
    prismaMocks.leagueMemberFindMany.mockResolvedValue([]);
  });

  it('does not treat a removed member as belonging to the league', async () => {
    prismaMocks.leagueFindUnique.mockResolvedValue({
      ownerId: 'owner-user',
      members: [
        {
          id: 'member-2',
          userId: 'removed-user',
          role: 'MANAGER',
          teamName: 'Gone FC',
          joinedAt: new Date('2026-06-01T00:00:00.000Z'),
          isActive: false,
          status: 'removed',
        },
      ],
    });

    await expect(getLeagueMembership('league-1', 'removed-user')).resolves.toEqual({
      isMember: false,
      source: 'none',
    });
    expect(adminMocks.doc).not.toHaveBeenCalled();
  });

  it('reads active Prisma league membership without touching Firestore', async () => {
    prismaMocks.leagueFindUnique.mockResolvedValue({
      ownerId: 'owner-user',
      members: [
        {
          id: 'member-1',
          userId: 'owner-user',
          role: 'OWNER',
          teamName: 'Owner Team',
          teamLogoUrl: 'https://cdn.example.com/owner.png',
          teamLogoPositionX: 35,
          teamLogoPositionY: 70,
          teamLogoZoom: 1.6,
          joinedAt: new Date('2026-06-01T00:00:00.000Z'),
          isActive: true,
          status: 'ACTIVE',
        },
      ],
    });

    const result = await getLeagueMembership('league-1', 'owner-user');

    expect(result).toEqual({
      isMember: true,
      source: 'prisma',
      memberDocId: 'member-1',
      data: {
        leagueId: 'league-1',
        userId: 'owner-user',
        role: 'OWNER',
        teamName: 'Owner Team',
        teamLogoUrl: 'https://cdn.example.com/owner.png',
        teamLogoPositionX: 35,
        teamLogoPositionY: 70,
        teamLogoZoom: 1.6,
        joinedAt: new Date('2026-06-01T00:00:00.000Z'),
        isActive: true,
        status: 'ACTIVE',
      },
    });
    expect(adminMocks.doc).not.toHaveBeenCalled();
    expect(adminMocks.collection).not.toHaveBeenCalled();
  });

  it('does not treat a Firestore-only member as a member when the league has no Prisma row', async () => {
    const firestoreMember = {
      exists: true,
      id: 'user-1',
      data: () => ({ leagueId: 'league-1', userId: 'user-1', role: 'owner', isActive: true }),
    };
    adminMocks.doc.mockReturnValue({ get: vi.fn().mockResolvedValue(firestoreMember) });
    adminMocks.collection.mockImplementation(() => {
      throw new Error('Firestore must not decide membership');
    });

    await expect(verifyLeagueMembership('league-1', 'user-1')).resolves.toEqual({
      isMember: false,
      source: 'none',
    });
    await expect(getLeagueMembership('league-1', 'user-1')).resolves.toEqual({
      isMember: false,
      source: 'none',
    });
    expect(adminMocks.doc).not.toHaveBeenCalled();
    expect(adminMocks.collection).not.toHaveBeenCalled();
  });

  it('does not treat a Firestore-only member as a member of a Prisma league', async () => {
    prismaMocks.leagueFindUnique.mockResolvedValue({ ownerId: 'owner-user', members: [] });

    await expect(verifyLeagueMembership('league-1', 'firestore-user')).resolves.toEqual({
      isMember: false,
      source: 'none',
    });
    expect(adminMocks.doc).not.toHaveBeenCalled();
    expect(adminMocks.collection).not.toHaveBeenCalled();
  });

  it('lists no members for a league with no Prisma row, without reading Firestore', async () => {
    adminMocks.collection.mockImplementation(() => {
      throw new Error('Firestore must not decide the member list');
    });

    await expect(listActiveLeagueMembers('league-1')).resolves.toEqual([]);
    expect(adminMocks.collection).not.toHaveBeenCalled();
  });

  it("lists a user's active league memberships from Prisma only", async () => {
    const joinedAt = new Date('2026-06-01T00:00:00.000Z');
    const row = {
      teamLogoUrl: null,
      teamLogoPositionX: null,
      teamLogoPositionY: null,
      teamLogoZoom: null,
      joinedAt,
      leftAt: null,
      isActive: true,
      status: 'ACTIVE',
      isCoCommissioner: false,
    };
    prismaMocks.leagueMemberFindMany.mockResolvedValue([
      {
        ...row,
        id: 'm-1',
        leagueId: 'league-1',
        userId: 'user-1',
        role: 'OWNER',
        teamName: 'Owned FC',
        league: { ownerId: 'user-1' },
      },
      {
        ...row,
        id: 'm-2',
        leagueId: 'league-2',
        userId: 'user-1',
        role: 'MANAGER',
        teamName: 'Gone FC',
        isActive: false,
        status: 'REMOVED',
        leftAt: joinedAt,
        league: { ownerId: 'someone-else' },
      },
      {
        ...row,
        id: 'm-3',
        leagueId: 'league-3',
        userId: 'user-1',
        role: 'MANAGER',
        teamName: 'Co FC',
        isCoCommissioner: true,
        league: { ownerId: 'someone-else' },
      },
    ]);
    adminMocks.collectionGroup.mockImplementation(() => {
      throw new Error('Firestore must not decide memberships');
    });

    const result = await listActiveUserLeagueMemberships('user-1');

    expect(prismaMocks.leagueMemberFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } })
    );
    expect(result).toEqual([
      {
        id: 'm-1',
        leagueId: 'league-1',
        userId: 'user-1',
        role: 'owner',
        teamName: 'Owned FC',
        joinedAt,
        isActive: true,
        source: 'prisma',
      },
      {
        id: 'm-3',
        leagueId: 'league-3',
        userId: 'user-1',
        role: 'admin',
        teamName: 'Co FC',
        joinedAt,
        isActive: true,
        source: 'prisma',
      },
    ]);
    expect(adminMocks.collectionGroup).not.toHaveBeenCalled();
    expect(adminMocks.collection).not.toHaveBeenCalled();
  });

  it('lists members of a Prisma league from Prisma, skipping removed rows', async () => {
    const joinedAt = new Date('2026-06-01T00:00:00.000Z');
    prismaMocks.leagueFindUnique.mockResolvedValue({
      ownerId: 'owner-user',
      members: [
        {
          id: 'm-owner',
          userId: 'owner-user',
          role: 'OWNER',
          teamName: 'Owner FC',
          teamLogoUrl: null,
          teamLogoPositionX: null,
          teamLogoPositionY: null,
          teamLogoZoom: null,
          joinedAt,
          leftAt: null,
          isActive: true,
          status: 'ACTIVE',
          isCoCommissioner: false,
        },
        {
          id: 'm-co',
          userId: 'co-user',
          role: 'MANAGER',
          teamName: 'Co FC',
          teamLogoUrl: 'https://cdn.example.com/co.png',
          teamLogoPositionX: null,
          teamLogoPositionY: null,
          teamLogoZoom: null,
          joinedAt,
          leftAt: null,
          isActive: true,
          status: 'ACTIVE',
          isCoCommissioner: true,
        },
        {
          id: 'm-gone',
          userId: 'gone-user',
          role: 'MANAGER',
          teamName: 'Gone FC',
          teamLogoUrl: null,
          teamLogoPositionX: null,
          teamLogoPositionY: null,
          teamLogoZoom: null,
          joinedAt,
          leftAt: joinedAt,
          isActive: false,
          status: 'removed',
          isCoCommissioner: false,
        },
      ],
    });

    const members = await listActiveLeagueMembers('league-1');

    expect(members).toEqual([
      {
        id: 'm-owner',
        leagueId: 'league-1',
        userId: 'owner-user',
        role: 'owner',
        teamName: 'Owner FC',
        joinedAt,
        isActive: true,
        source: 'prisma',
      },
      {
        id: 'm-co',
        leagueId: 'league-1',
        userId: 'co-user',
        role: 'admin',
        teamName: 'Co FC',
        teamLogoUrl: 'https://cdn.example.com/co.png',
        joinedAt,
        isActive: true,
        source: 'prisma',
      },
    ]);
    expect(adminMocks.collection).not.toHaveBeenCalled();
  });
});
