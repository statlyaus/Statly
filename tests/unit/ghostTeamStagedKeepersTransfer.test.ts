import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { transferStagedMigrationSlotRoster } from '@/server/leagues/inheritedSquad';
import { joinLeague, removeLeagueMigrationSlot } from '@/server/leagues/memberCommands';

describe('Ghost Team staged prior-roster transfer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('atomically transfers staged LeaguePriorRosterPlayer rows to the new LeagueMember when claiming a Ghost Team', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const deleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const slotUpdate = vi.fn().mockResolvedValue({});

    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      league: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'league-1',
          name: 'Keeper League',
          inviteCode: 'KEEP1234',
          ownerId: 'owner-1',
          activeSeasonId: 'season-1',
          settings: {
            maxTeams: 4,
            keeperCount: 2,
            keeperLockAt: null,
            timeZone: 'Australia/Melbourne',
            pickOrder: 'MANUAL',
            startAt: null,
            leagueFormat: 'STANDARD',
            bloodsuckerMemberId: null,
            competitionStatus: 'SETUP',
            competitionPublishedAt: null,
          },
          members: [
            {
              id: 'm1',
              userId: 'owner-1',
              teamName: 'Alpha FC',
              draftSlot: 1,
              isActive: true,
              status: 'ACTIVE',
              leftAt: null,
            },
          ],
          migrationSlots: [
            {
              id: 'slot-1',
              teamName: 'Spoon Collectors',
              status: 'UNCLAIMED',
            },
          ],
          drafts: [],
        }),
      },
      user: { upsert: vi.fn().mockResolvedValue({}) },
      leagueMember: {
        create: vi.fn().mockResolvedValue({
          id: 'league-1_coach-2',
          leagueId: 'league-1',
          userId: 'coach-2',
          teamName: 'Spoon Collectors',
          draftSlot: 2,
          isActive: true,
          status: 'ACTIVE',
        }),
      },
      leagueMigrationSlot: {
        update: slotUpdate,
      },
      leaguePriorRosterPlayer: {
        findMany: vi
          .fn()
          // 1. Staged rows on slot-1
          .mockResolvedValueOnce([
            { id: 'pr-1', playerId: 'p-1' },
            { id: 'pr-2', playerId: 'p-2' },
          ])
          // 2. Existing rows on the joining member (none)
          .mockResolvedValueOnce([]),
        updateMany,
        deleteMany,
      },
      leagueCompetitionAudit: {
        create: auditCreate,
      },
      draftOrder: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const client = { $transaction: (cb: (t: typeof tx) => unknown) => cb(tx) } as never;

    const result = await joinLeague(
      {
        leagueId: 'league-1',
        inviteCode: 'KEEP1234',
        userId: 'coach-2',
        migrationSlotId: 'slot-1',
      },
      client
    );

    expect(result).toMatchObject({ ok: true });
    expect(slotUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'slot-1' },
        data: expect.objectContaining({
          status: 'CLAIMED',
          claimedByMemberId: 'league-1_coach-2',
        }),
      })
    );
    expect(deleteMany).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['pr-1', 'pr-2'] } },
      data: { memberId: 'league-1_coach-2', migrationSlotId: null },
    });
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leagueId: 'league-1',
        actorMemberId: 'league-1_coach-2',
        payloadJson: expect.objectContaining({
          reason: 'STAGED_ROSTER_TRANSFERRED',
          seasonId: 'season-1',
          migrationSlotId: 'slot-1',
          toMemberId: 'league-1_coach-2',
          playerCount: 2,
        }),
      }),
    });
  });

  it('deduplicates safely when the claiming member already holds a staged player', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({});

    const tx = {
      leaguePriorRosterPlayer: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([
            { id: 'pr-dup', playerId: 'p-1' },
            { id: 'pr-new', playerId: 'p-2' },
          ])
          .mockResolvedValueOnce([{ playerId: 'p-1' }]),
        deleteMany,
        updateMany,
      },
      leagueCompetitionAudit: {
        create: auditCreate,
      },
    } as never;

    const transferred = await transferStagedMigrationSlotRoster(tx, {
      leagueId: 'league-1',
      seasonId: 'season-1',
      migrationSlotId: 'slot-1',
      joiner: { id: 'm-returning', teamName: 'Returning FC' },
    });

    expect(transferred).toBe(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['pr-dup'] } },
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['pr-new'] } },
      data: { memberId: 'm-returning', migrationSlotId: null },
    });
    expect(auditCreate).toHaveBeenCalledTimes(1);
  });

  it('clears staged prior-roster rows when an unclaimed Ghost Team is removed', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 2 });
    const slotUpdate = vi.fn().mockResolvedValue({ id: 'slot-1', status: 'REMOVED' });
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      league: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'league-1',
          ownerId: 'owner-1',
          settings: { competitionPublishedAt: null },
          drafts: [],
        }),
      },
      leagueMigrationSlot: {
        findFirst: vi.fn().mockResolvedValue({ id: 'slot-1', status: 'UNCLAIMED' }),
        update: slotUpdate,
      },
      leaguePriorRosterPlayer: {
        deleteMany,
      },
    };
    const client = { $transaction: (cb: (t: typeof tx) => unknown) => cb(tx) } as never;

    const result = await removeLeagueMigrationSlot(
      { leagueId: 'league-1', actorUserId: 'owner-1', slotId: 'slot-1' },
      client
    );

    expect(result).toEqual({ ok: true, data: { slotId: 'slot-1' } });
    expect(deleteMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', migrationSlotId: 'slot-1' },
    });
    expect(slotUpdate).toHaveBeenCalledWith({
      where: { id: 'slot-1' },
      data: { status: 'REMOVED' },
    });
  });
});
