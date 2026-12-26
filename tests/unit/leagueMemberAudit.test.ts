import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/server/draft/draftOrderWriter', () => ({ writeDraftOrder: vi.fn() }));
vi.mock('@/server/leagues/leagueFormat', () => ({ clearBloodsuckerOnDeparture: vi.fn() }));

import { removeLeagueMember, transferLeagueOwnership } from '@/server/leagues/memberCommands';

const member = (id: string, userId: string) => ({
  id,
  userId,
  isActive: true,
  status: 'ACTIVE',
  draftSlot: null,
});

const tx = {
  $executeRaw: vi.fn().mockResolvedValue(1),
  league: { findUnique: vi.fn(), update: vi.fn() },
  leagueMember: { update: vi.fn(), updateMany: vi.fn() },
  leagueMigrationSlot: { updateMany: vi.fn() },
  leagueCompetitionAudit: { create: vi.fn() },
  leagueSettings: { updateMany: vi.fn() },
};
const client = { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never;

describe('membership changes are audited (league-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // No published fixture to withdraw.
    tx.leagueSettings.updateMany.mockResolvedValue({ count: 0 });
    const league = {
      id: 'league-1',
      ownerId: 'owner',
      settings: {
        competitionPublishedAt: null,
        leagueFormat: 'STANDARD',
        bloodsuckerMemberId: null,
      },
      members: [member('m-owner', 'owner'), member('m-2', 'user-2')],
      drafts: [],
    };
    // The same lookup finds the league by id and checks that a new invite code is free.
    tx.league.findUnique.mockImplementation(async ({ where }: { where: { id?: string } }) =>
      where.id ? league : null
    );
  });

  it('records a member removal with who removed whom', async () => {
    await removeLeagueMember(
      { leagueId: 'league-1', actorUserId: 'owner', targetUserId: 'user-2' },
      client
    );

    expect(tx.leagueCompetitionAudit.create).toHaveBeenCalledWith({
      data: {
        leagueId: 'league-1',
        actorMemberId: 'm-owner',
        eventType: 'MEMBER_REMOVED',
        payloadJson: { memberId: 'm-2', userId: 'user-2', left: false },
      },
    });
  });

  it('gives the league a new invite code when the owner removes someone', async () => {
    const result = await removeLeagueMember(
      { leagueId: 'league-1', actorUserId: 'owner', targetUserId: 'user-2' },
      client
    );

    if (!result.ok) throw new Error(result.message);
    expect(result.data.inviteCode).toMatch(/^[A-Z2-9]{8}$/);
    expect(tx.league.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'league-1' },
      data: { inviteCode: result.data.inviteCode },
    });
  });

  it('keeps the invite code when a manager leaves by choice', async () => {
    const result = await removeLeagueMember(
      { leagueId: 'league-1', actorUserId: 'user-2', targetUserId: 'user-2' },
      client
    );

    expect(result).toMatchObject({ ok: true, data: { left: true, inviteCode: null } });
    expect(tx.league.update).not.toHaveBeenCalled();
  });

  it("names the league's draft so the caller can evict the removed member's draft sockets", async () => {
    tx.league.findUnique.mockResolvedValueOnce({
      id: 'league-1',
      ownerId: 'owner',
      settings: {
        competitionPublishedAt: null,
        leagueFormat: 'STANDARD',
        bloodsuckerMemberId: null,
      },
      members: [member('m-owner', 'owner'), member('m-2', 'user-2')],
      drafts: [
        {
          id: 'draft-1',
          status: 'SCHEDULED',
          startedAt: null,
          lobbyStatus: 'COUNTDOWN',
          _count: { picks: 0 },
        },
      ],
    });

    const result = await removeLeagueMember(
      { leagueId: 'league-1', actorUserId: 'owner', targetUserId: 'user-2' },
      client
    );

    expect(result).toMatchObject({
      ok: true,
      data: { removedUserId: 'user-2', draftId: 'draft-1' },
    });
  });

  it('records an ownership transfer with the old and new owner', async () => {
    await transferLeagueOwnership(
      { leagueId: 'league-1', actorUserId: 'owner', targetUserId: 'user-2' },
      client
    );

    expect(tx.leagueCompetitionAudit.create).toHaveBeenCalledWith({
      data: {
        leagueId: 'league-1',
        actorMemberId: 'm-owner',
        eventType: 'OWNERSHIP_TRANSFERRED',
        payloadJson: { fromUserId: 'owner', toUserId: 'user-2', toMemberId: 'm-2' },
      },
    });
  });
});
