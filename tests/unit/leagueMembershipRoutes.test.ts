import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
}));

const firestoreMocks = vi.hoisted(() => ({
  batch: vi.fn(),
  collection: vi.fn(),
}));

const membershipMocks = vi.hoisted(() => ({
  getLeagueMemberDocId: vi.fn(),
  listActiveLeagueMembers: vi.fn(),
  listActiveFirestoreLeagueMembers: vi.fn(),
  queueLeagueMembershipPatch: vi.fn(),
  queueLeagueMembershipSet: vi.fn(),
  verifyLeagueMembership: vi.fn(),
}));

const memberCommandMocks = vi.hoisted(() => ({
  findPrismaLeagueIdByInviteCode: vi.fn(),
  joinLeague: vi.fn(),
  removeLeagueMember: vi.fn(),
  updateLeagueMember: vi.fn(),
  transferLeagueOwnership: vi.fn(),
}));

const activityMocks = vi.hoisted(() => ({ announceMemberChange: vi.fn() }));
vi.mock('@/server/leagues/memberActivity', () => activityMocks);

const prismaMocks = vi.hoisted(() => ({
  leagueFindUnique: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: authMocks.getAuthenticatedUserId,
}));

vi.mock('../../src/lib/serverAuth', () => ({
  getAuthenticatedUserId: authMocks.getAuthenticatedUserId,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    batch: firestoreMocks.batch,
    collection: firestoreMocks.collection,
  },
}));

vi.mock('../../src/lib/firebaseAdmin', () => ({
  adminDb: {
    batch: firestoreMocks.batch,
    collection: firestoreMocks.collection,
  },
}));

vi.mock('@/lib/leagueMembership', () => ({
  getLeagueMemberDocId: membershipMocks.getLeagueMemberDocId,
  listActiveLeagueMembers: membershipMocks.listActiveLeagueMembers,
  listActiveFirestoreLeagueMembers: membershipMocks.listActiveFirestoreLeagueMembers,
  queueLeagueMembershipPatch: membershipMocks.queueLeagueMembershipPatch,
  queueLeagueMembershipSet: membershipMocks.queueLeagueMembershipSet,
  verifyLeagueMembership: membershipMocks.verifyLeagueMembership,
}));

vi.mock('../../src/lib/leagueMembership', () => ({
  getLeagueMemberDocId: membershipMocks.getLeagueMemberDocId,
  listActiveLeagueMembers: membershipMocks.listActiveLeagueMembers,
  listActiveFirestoreLeagueMembers: membershipMocks.listActiveFirestoreLeagueMembers,
  queueLeagueMembershipPatch: membershipMocks.queueLeagueMembershipPatch,
  queueLeagueMembershipSet: membershipMocks.queueLeagueMembershipSet,
  verifyLeagueMembership: membershipMocks.verifyLeagueMembership,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: { league: { findUnique: prismaMocks.leagueFindUnique } },
}));

vi.mock('../../src/lib/prisma', () => ({
  prisma: { league: { findUnique: prismaMocks.leagueFindUnique } },
}));

vi.mock('@/server/leagues/memberCommands', () => memberCommandMocks);

vi.mock('../../src/server/leagues/memberCommands', () => memberCommandMocks);

vi.mock('@/lib/requestTracing', () => ({
  withRequestTracing: () => ({
    complete: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock('../../src/lib/requestTracing', () => ({
  withRequestTracing: () => ({
    complete: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    apiError: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('../../src/lib/logger', () => ({
  logger: {
    apiError: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('league membership route Firestore architecture', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    authMocks.getAuthenticatedUserId.mockResolvedValue('request-user');
    membershipMocks.getLeagueMemberDocId.mockImplementation(
      (leagueId: string, userId: string) => `${leagueId}_${userId}`
    );
    membershipMocks.queueLeagueMembershipSet.mockReturnValue('league-1_request-user');
    membershipMocks.queueLeagueMembershipPatch.mockImplementation(() => undefined);
    membershipMocks.verifyLeagueMembership.mockResolvedValue({
      isMember: true,
      source: 'embedded',
      memberDocId: 'league-1_request-user',
    });
    prismaMocks.leagueFindUnique.mockResolvedValue({ id: 'league-1' });
    // These leagues are Firestore-only legacy leagues with no Prisma row.
    memberCommandMocks.findPrismaLeagueIdByInviteCode.mockResolvedValue(null);
    memberCommandMocks.joinLeague.mockResolvedValue({
      ok: false,
      code: 'league-not-found',
      message: 'League not found.',
    });
  });

  it('keeps join and member mutation business logic off the top-level leagueMembers mirror', () => {
    const routeSources = [
      'src/app/api/leagues/join/route.ts',
      'src/app/api/leagues/[id]/members/route.ts',
    ].map((filePath) => readFileSync(join(process.cwd(), filePath), 'utf8'));

    for (const source of routeSources) {
      expect(source).not.toMatch(/collection\(['"]leagueMembers['"]\)/);
    }
  });

  it('routes every invite code through the Prisma league lookup', () => {
    const source = readFileSync(join(process.cwd(), 'src/app/api/leagues/join/route.ts'), 'utf8');

    expect(source).toContain('findPrismaLeagueIdByInviteCode(normalizedCode)');
    expect(source).not.toContain(".where('code'");
    expect(source).not.toContain('runTransaction');
    expect(source).not.toContain("normalizedCode === '123ABC'");
    expect(source).not.toContain("id: 'test-league-id'");
  });

  it('keeps development member fixtures quarantined from production reads', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/app/api/leagues/[id]/members/route.ts'),
      'utf8'
    );

    expect(source).toContain("process.env.NODE_ENV !== 'production'");
    expect(source).toContain('development-league-id');
    expect(source).not.toContain('test-league-id');
  });

  it('does not expose league samples when a join code is missing', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue('joining-user');

    const { POST: joinLeague } = await import('../../src/app/api/leagues/join/route');
    const response = await joinLeague(
      jsonRequest('/api/leagues/join', { code: 'missing', teamName: 'New Team' })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ success: false, error: 'League with code "MISSING" not found.' });
    expect(firestoreMocks.collection).not.toHaveBeenCalled();
  });

  it('tells the league when a manager joins by invite code', async () => {
    const batch = { commit: vi.fn().mockResolvedValue(undefined), set: vi.fn(), update: vi.fn() };
    authMocks.getAuthenticatedUserId.mockResolvedValue('joining-user');
    memberCommandMocks.findPrismaLeagueIdByInviteCode.mockResolvedValue('league-1');
    memberCommandMocks.joinLeague.mockResolvedValue({
      ok: true,
      data: {
        member: {
          id: 'member-new',
          leagueId: 'league-1',
          userId: 'joining-user',
          role: 'member',
          teamName: 'New Team',
          joinedAt: '2026-12-13T01:00:00.000Z',
          isActive: true,
        },
        memberCount: 3,
        draftSlot: 3,
        league: { id: 'league-1', name: 'AFL Keepers', inviteCode: 'JOIN1234', draftDate: null },
      },
    });
    firestoreMocks.batch.mockReturnValue(batch);
    firestoreMocks.collection.mockReturnValue({ doc: vi.fn(() => ({})) });

    const { POST: joinLeague } = await import('../../src/app/api/leagues/join/route');
    const response = await joinLeague(
      jsonRequest('/api/leagues/join', { code: 'join1234', teamName: 'New Team' })
    );

    expect(response.status).toBe(201);
    expect(activityMocks.announceMemberChange).toHaveBeenCalledWith({
      leagueId: 'league-1',
      memberId: 'member-new',
      teamName: 'New Team',
      change: 'joined',
      at: new Date('2026-12-13T01:00:00.000Z'),
    });
  });

  it('updates a Prisma league member through the command, then projects it to Firestore', async () => {
    const batch = { commit: vi.fn().mockResolvedValue(undefined), set: vi.fn(), update: vi.fn() };
    authMocks.getAuthenticatedUserId.mockResolvedValue('owner-user');
    memberCommandMocks.updateLeagueMember.mockResolvedValue({
      ok: true,
      data: { userId: 'target-user', teamName: 'Renamed Team', role: 'member' },
    });
    firestoreMocks.batch.mockReturnValue(batch);
    membershipMocks.listActiveFirestoreLeagueMembers.mockResolvedValue([
      activeMember({ id: 'league-1_target-user', userId: 'target-user', teamName: 'Old Team' }),
    ]);

    const { POST: mutateLeagueMember } =
      await import('../../src/app/api/leagues/[id]/members/route');
    const response = await mutateLeagueMember(
      jsonRequest('/api/leagues/league-1/members', {
        action: 'updateMember',
        targetUserId: 'target-user',
        updates: { teamName: 'Renamed Team' },
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );

    expect(response.status).toBe(200);
    expect(memberCommandMocks.updateLeagueMember).toHaveBeenCalledWith({
      leagueId: 'league-1',
      actorUserId: 'owner-user',
      targetUserId: 'target-user',
      teamName: 'Renamed Team',
      role: undefined,
    });
    expect(membershipMocks.queueLeagueMembershipPatch).toHaveBeenCalledWith(
      batch,
      'league-1',
      'target-user',
      { teamName: 'Renamed Team', role: 'member' },
      { topLevelMemberId: 'league-1_target-user' }
    );
  });

  it('refuses to update a member of a league with no Prisma row without touching Firestore', async () => {
    memberCommandMocks.updateLeagueMember.mockResolvedValue({
      ok: false,
      code: 'league-not-found',
      message: 'League not found.',
    });
    authMocks.getAuthenticatedUserId.mockResolvedValue('owner-user');
    firestoreMocks.collection.mockImplementation(() => {
      throw new Error('Unexpected Firestore read for a league with no Prisma row');
    });

    const { POST: mutateLeagueMember } =
      await import('../../src/app/api/leagues/[id]/members/route');
    const response = await mutateLeagueMember(
      jsonRequest('/api/leagues/legacy-league/members', {
        action: 'updateMember',
        targetUserId: 'target-user',
        updates: { teamName: 'Renamed Team' },
      }),
      { params: Promise.resolve({ id: 'legacy-league' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toMatchObject({ success: false, code: 'league-not-found' });
    expect(firestoreMocks.collection).not.toHaveBeenCalled();
    expect(firestoreMocks.batch).not.toHaveBeenCalled();
    expect(membershipMocks.queueLeagueMembershipPatch).not.toHaveBeenCalled();
  });

  it('removes a member through the Prisma command, then projects the removal to Firestore', async () => {
    const batch = { commit: vi.fn().mockResolvedValue(undefined), set: vi.fn(), update: vi.fn() };
    const leagueDocRef = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        id: 'league-1',
        data: () => ({
          id: 'league-1',
          name: 'AFL Keepers',
          ownerId: 'owner-user',
          status: 'preseason',
          maxTeams: 4,
        }),
      }),
    };
    const leaguesCollection = {
      doc: vi.fn(() => leagueDocRef),
    };

    authMocks.getAuthenticatedUserId.mockResolvedValue('owner-user');
    memberCommandMocks.removeLeagueMember.mockResolvedValue({
      ok: true,
      data: {
        removedUserId: 'target-user',
        memberCount: 2,
        member: { id: 'member-target', teamName: 'Target Team' },
        left: false,
        leftAt: new Date('2026-12-13T01:00:00.000Z'),
      },
    });
    firestoreMocks.batch.mockReturnValue(batch);
    firestoreMocks.collection.mockImplementation((collectionName: string) => {
      if (collectionName === 'leagues') return leaguesCollection;
      throw new Error(`Unexpected top-level collection read: ${collectionName}`);
    });
    membershipMocks.listActiveFirestoreLeagueMembers.mockResolvedValue([
      activeMember({
        id: 'league-1_owner-user',
        userId: 'owner-user',
        teamName: 'Owner Team',
        role: 'owner',
      }),
      activeMember({
        id: 'league-1_target-user',
        userId: 'target-user',
        teamName: 'Target Team',
      }),
      activeMember({ id: 'league-1_other-user', userId: 'other-user', teamName: 'Other Team' }),
    ]);

    const { POST: mutateLeagueMember } =
      await import('../../src/app/api/leagues/[id]/members/route');
    const response = await mutateLeagueMember(
      jsonRequest('/api/leagues/league-1/members', {
        action: 'removeMember',
        targetUserId: 'target-user',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      removedUserId: 'target-user',
      memberCount: 2,
    });
    expect(membershipMocks.queueLeagueMembershipPatch).toHaveBeenCalledWith(
      batch,
      'league-1',
      'target-user',
      expect.objectContaining({ isActive: false }),
      { topLevelMemberId: 'league-1_target-user' }
    );
    expect(batch.update).toHaveBeenCalledWith(leagueDocRef, { memberCount: 2 });
    expect(memberCommandMocks.removeLeagueMember).toHaveBeenCalledWith({
      leagueId: 'league-1',
      actorUserId: 'owner-user',
      targetUserId: 'target-user',
    });
    expect(memberCommandMocks.removeLeagueMember.mock.invocationCallOrder[0]).toBeLessThan(
      batch.commit.mock.invocationCallOrder[0]
    );
    expect(activityMocks.announceMemberChange).toHaveBeenCalledWith({
      leagueId: 'league-1',
      memberId: 'member-target',
      teamName: 'Target Team',
      change: 'removed',
      at: new Date('2026-12-13T01:00:00.000Z'),
    });
  });

  it('refuses removal after the draft starts without writing the Firestore projection', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue('owner-user');
    memberCommandMocks.removeLeagueMember.mockResolvedValue({
      ok: false,
      code: 'draft-started',
      message: 'Managers can only be removed before the draft starts.',
    });
    firestoreMocks.collection.mockImplementation(() => {
      throw new Error('Unexpected Firestore write after a refused command');
    });

    const { POST: mutateLeagueMember } =
      await import('../../src/app/api/leagues/[id]/members/route');
    const response = await mutateLeagueMember(
      jsonRequest('/api/leagues/league-1/members', {
        action: 'removeMember',
        targetUserId: 'target-user',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({
      success: false,
      error: 'Managers can only be removed before the draft starts.',
    });
    expect(firestoreMocks.batch).not.toHaveBeenCalled();
  });

  it('transfers ownership through the Prisma command, then projects the new owner', async () => {
    const batch = { commit: vi.fn().mockResolvedValue(undefined), set: vi.fn(), update: vi.fn() };
    const leagueDocRef = { get: vi.fn() };
    authMocks.getAuthenticatedUserId.mockResolvedValue('owner-user');
    memberCommandMocks.transferLeagueOwnership.mockResolvedValue({
      ok: true,
      data: { ownerUserId: 'target-user' },
    });
    firestoreMocks.batch.mockReturnValue(batch);
    firestoreMocks.collection.mockImplementation((collectionName: string) => {
      if (collectionName === 'leagues') return { doc: vi.fn(() => leagueDocRef) };
      throw new Error(`Unexpected top-level collection read: ${collectionName}`);
    });
    membershipMocks.listActiveFirestoreLeagueMembers.mockResolvedValue([
      activeMember({
        id: 'league-1_owner-user',
        userId: 'owner-user',
        teamName: 'Owner',
        role: 'owner',
      }),
      activeMember({ id: 'league-1_target-user', userId: 'target-user', teamName: 'Target' }),
    ]);

    const { POST: mutateLeagueMember } =
      await import('../../src/app/api/leagues/[id]/members/route');
    const response = await mutateLeagueMember(
      jsonRequest('/api/leagues/league-1/members', {
        action: 'transferOwnership',
        targetUserId: 'target-user',
      }),
      { params: Promise.resolve({ id: 'league-1' }) }
    );

    expect(response.status).toBe(200);
    expect(memberCommandMocks.transferLeagueOwnership).toHaveBeenCalledWith({
      leagueId: 'league-1',
      actorUserId: 'owner-user',
      targetUserId: 'target-user',
    });
    expect(batch.update).toHaveBeenCalledWith(leagueDocRef, { ownerId: 'target-user' });
    // Prisma makes the previous owner an ordinary MANAGER; the projection must not grant admin.
    expect(membershipMocks.queueLeagueMembershipPatch).toHaveBeenCalledWith(
      batch,
      'league-1',
      'owner-user',
      { role: 'member' },
      { topLevelMemberId: 'league-1_owner-user' }
    );
  });

  it('lists members of a Prisma league that has no Firestore document', async () => {
    firestoreMocks.collection.mockImplementation(() => {
      throw new Error('Unexpected Firestore read for a Prisma league');
    });
    membershipMocks.verifyLeagueMembership.mockResolvedValue({
      isMember: true,
      source: 'prisma',
      memberDocId: 'member-request-user',
    });
    membershipMocks.listActiveLeagueMembers.mockResolvedValue([
      {
        ...activeMember({ id: 'member-owner', userId: 'owner-user', teamName: 'Owner Team' }),
        role: 'owner',
        joinedAt: new Date('2026-05-30T00:00:00.000Z'),
        source: 'prisma',
      },
      {
        ...activeMember({ id: 'member-request-user', userId: 'request-user', teamName: 'Mine' }),
        source: 'prisma',
      },
    ]);

    const { GET: getLeagueMembers } = await import('../../src/app/api/leagues/[id]/members/route');
    const response = await getLeagueMembers(
      new Request('https://statly.test/api/leagues/league-1/members') as NextRequest,
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: [
        {
          id: 'member-owner',
          leagueId: 'league-1',
          userId: 'owner-user',
          role: 'owner',
          teamName: 'Owner Team',
          joinedAt: '2026-05-30T00:00:00.000Z',
          isActive: true,
        },
        {
          id: 'member-request-user',
          leagueId: 'league-1',
          userId: 'request-user',
          role: 'member',
          teamName: 'Mine',
          joinedAt: '2026-05-31T00:00:00.000Z',
          isActive: true,
        },
      ],
    });
    expect(prismaMocks.leagueFindUnique).toHaveBeenCalledWith({
      where: { id: 'league-1' },
      select: { id: true },
    });
    expect(firestoreMocks.collection).not.toHaveBeenCalled();
  });

  it('returns not found for a league with no Prisma row without consulting Firestore', async () => {
    prismaMocks.leagueFindUnique.mockResolvedValue(null);
    firestoreMocks.collection.mockImplementation(() => {
      throw new Error('Unexpected Firestore read for a league with no Prisma row');
    });

    const { GET: getLeagueMembers } = await import('../../src/app/api/leagues/[id]/members/route');
    const response = await getLeagueMembers(
      new Request('https://statly.test/api/leagues/legacy-league/members') as NextRequest,
      { params: Promise.resolve({ id: 'legacy-league' }) }
    );

    expect(response.status).toBe(404);
    expect(membershipMocks.verifyLeagueMembership).not.toHaveBeenCalled();
    expect(membershipMocks.listActiveLeagueMembers).not.toHaveBeenCalled();
    expect(firestoreMocks.collection).not.toHaveBeenCalled();
  });

  it('rejects member list reads when the requester is not a member, without reading Firestore', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue('outside-user');
    membershipMocks.verifyLeagueMembership.mockResolvedValue({ isMember: false, source: 'none' });
    firestoreMocks.collection.mockImplementation(() => {
      throw new Error('Unexpected Firestore league read');
    });

    const { GET: getLeagueMembers } = await import('../../src/app/api/leagues/[id]/members/route');
    const response = await getLeagueMembers(
      new Request('https://statly.test/api/leagues/league-1/members') as NextRequest,
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(membershipMocks.verifyLeagueMembership).toHaveBeenCalledWith('league-1', 'outside-user');
    expect(membershipMocks.listActiveLeagueMembers).not.toHaveBeenCalled();
    expect(firestoreMocks.collection).not.toHaveBeenCalled();
  });
});

function jsonRequest(path: string, body: unknown): NextRequest {
  return new Request(`https://statly.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as NextRequest;
}

function activeMember(overrides: { id: string; userId: string; teamName: string; role?: string }) {
  return {
    id: overrides.id,
    leagueId: 'league-1',
    userId: overrides.userId,
    role: overrides.role ?? 'member',
    teamName: overrides.teamName,
    joinedAt: '2026-05-31T00:00:00.000Z',
    isActive: true,
    source: 'embedded',
  };
}
