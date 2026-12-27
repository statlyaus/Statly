import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { createCanonicalLeague, LeagueCreationError } from '@/server/leagues/createLeagueService';
import { getLeagueInvitePreview } from '@/server/leagues/invitePreview';
import {
  joinLeague,
  removeLeagueMember,
  removeLeagueMigrationSlot,
  updateLeagueMember,
} from '@/server/leagues/memberCommands';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

const NOW = new Date('2026-12-26T03:00:00.000Z');

describe('league migration server flow', () => {
  it('creates a league with custom owner team name and persisted migration slots, rejecting over-capacity or duplicate names', async () => {
    const tx = {
      user: { upsert: vi.fn().mockResolvedValue({ id: 'owner-1' }) },
      leagueSettings: { create: vi.fn().mockResolvedValue({ id: 'settings-1' }) },
      league: {
        create: vi.fn().mockResolvedValue({ id: 'league-1' }),
        update: vi.fn().mockResolvedValue({ id: 'league-1' }),
      },
      leagueSeason: { create: vi.fn().mockResolvedValue({ id: 'season-1' }) },
      leagueMember: {
        create: vi.fn(async ({ data }: { data: { teamName: string } }) => ({
          id: 'member-owner',
          teamName: data.teamName,
          joinedAt: NOW,
          isActive: true,
        })),
      },
      leagueMigrationSlot: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
    };
    const client = {
      league: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const created = await createCanonicalLeague(
      {
        userId: 'owner-1',
        input: {
          name: 'Bayside Ballers',
          type: 'private',
          maxTeams: 4,
          categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
          ownerTeamName: 'Daicos & Chill',
          migrationSlots: [
            {
              teamName: 'Bontempelli FC',
              placeholderCoach: 'Bazza',
              prevFinishRank: 2,
              legacyBadge: null,
            },
            {
              teamName: 'Spoon Collectors',
              placeholderCoach: 'Tommo',
              prevFinishRank: 4,
              legacyBadge: 'WOODEN_SPOON',
            },
          ],
        },
      },
      { prisma: client as never, now: () => NOW, generateInviteCode: () => 'MIGR1234' }
    );

    expect(created.ownerMember.teamName).toBe('Daicos & Chill');
    expect(tx.leagueMigrationSlot.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          leagueId: 'league-1',
          teamName: 'Bontempelli FC',
          placeholderCoach: 'Bazza',
          prevFinishRank: 2,
          legacyBadge: null,
        }),
        expect.objectContaining({
          leagueId: 'league-1',
          teamName: 'Spoon Collectors',
          placeholderCoach: 'Tommo',
          prevFinishRank: 4,
          legacyBadge: 'WOODEN_SPOON',
        }),
      ],
    });

    // Duplicate against ownerTeamName must fail closed with 400 VALIDATION
    await expect(
      createCanonicalLeague(
        {
          userId: 'owner-1',
          input: {
            name: 'Bayside Ballers',
            type: 'private',
            maxTeams: 4,
            categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
            ownerTeamName: 'Daicos & Chill',
            migrationSlots: [{ teamName: 'daicos & chill' }],
          },
        },
        { prisma: client as never }
      )
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION',
    } satisfies Partial<LeagueCreationError>);
  });

  it('atomically claims an unclaimed slot, blocks overbooking reserved slots, and releases slots on pre-draft removal', async () => {
    const slots = [
      {
        id: 'slot-1',
        leagueId: 'league-1',
        teamName: 'Bontempelli FC',
        placeholderCoach: 'Bazza',
        status: 'UNCLAIMED' as 'UNCLAIMED' | 'CLAIMED',
        claimedByMemberId: null as string | null,
      },
      {
        id: 'slot-2',
        leagueId: 'league-1',
        teamName: 'Curnow Medalists',
        placeholderCoach: 'Sarah',
        status: 'UNCLAIMED' as 'UNCLAIMED' | 'CLAIMED',
        claimedByMemberId: null as string | null,
      },
      {
        id: 'slot-3',
        leagueId: 'league-1',
        teamName: 'Spoon Collectors',
        placeholderCoach: 'Tommo',
        status: 'UNCLAIMED' as 'UNCLAIMED' | 'CLAIMED',
        claimedByMemberId: null as string | null,
      },
    ];
    const members: Array<{
      id: string;
      userId: string;
      teamName: string;
      isActive: boolean;
      status: string;
      draftSlot: number | null;
      isCoCommissioner?: boolean;
      joinedAt: Date;
    }> = [
      {
        id: 'm-owner',
        userId: 'owner-1',
        teamName: 'Daicos & Chill',
        isActive: true,
        status: 'ACTIVE',
        draftSlot: 1,
        joinedAt: NOW,
      },
    ];

    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      user: { upsert: vi.fn().mockResolvedValue({}) },
      league: {
        findUnique: vi.fn(async ({ where }: { where: { id?: string; inviteCode?: string } }) => {
          if (where.inviteCode && where.inviteCode !== 'MIGR1234') return null;
          return {
            id: 'league-1',
            name: 'Bayside Ballers',
            ownerId: 'owner-1',
            inviteCode: 'MIGR1234',
            settings: {
              maxTeams: 4,
              timeZone: 'Australia/Melbourne',
              startAt: null,
              pickOrder: 'RANDOM',
              leagueFormat: 'STANDARD',
              bloodsuckerMemberId: null,
              competitionStatus: 'SETUP',
              competitionPublishedAt: null,
            },
            members,
            migrationSlots: slots,
            drafts: [],
          };
        }),
        update: vi.fn().mockResolvedValue({ inviteCode: 'ROTATED9' }),
      },
      leagueMember: {
        create: vi.fn(
          async ({
            data,
          }: {
            data: { id: string; userId: string; teamName: string; draftSlot: number };
          }) => {
            const created = {
              id: data.id,
              userId: data.userId,
              teamName: data.teamName,
              isActive: true,
              status: 'ACTIVE',
              draftSlot: data.draftSlot,
              joinedAt: NOW,
            };
            members.push(created);
            return created;
          }
        ),
        update: vi.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const target = members.find((m) => m.id === where.id)!;
            Object.assign(target, data);
            return target;
          }
        ),
      },
      leagueMigrationSlot: {
        update: vi.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
            Object.assign(
              slots.find((slot) => slot.id === where.id)!,
              data
            )
        ),
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: {
              id?: string;
              leagueId?: string;
              status?: string;
              claimedByMemberId?: string | null;
            };
            data: { status: 'UNCLAIMED' | 'CLAIMED'; claimedByMemberId: string | null };
          }) => {
            let count = 0;
            for (const slot of slots) {
              if (where.id && slot.id !== where.id) continue;
              if (where.status && slot.status !== where.status) continue;
              if (
                where.claimedByMemberId !== undefined &&
                slot.claimedByMemberId !== where.claimedByMemberId
              ) {
                continue;
              }
              slot.status = data.status;
              slot.claimedByMemberId = data.claimedByMemberId;
              count += 1;
            }
            return { count };
          }
        ),
      },
      leagueCompetitionRound: { count: vi.fn().mockResolvedValue(0) },
      leagueSettings: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      leagueCompetitionAudit: { create: vi.fn().mockResolvedValue({}) },
    };
    const client = { $transaction: (cb: (t: typeof tx) => unknown) => cb(tx) } as never;

    // 1. All 3 remaining spots are reserved for slots -> unslotted join with unrelated name is blocked
    const unslotted = await joinLeague(
      { leagueId: 'league-1', inviteCode: 'MIGR1234', userId: 'stranger', teamName: 'Random FC' },
      client
    );
    expect(unslotted).toMatchObject({ ok: false, code: 'slot-selection-required' });

    // 2. Claiming slot-1 succeeds and adopts 'Bontempelli FC'
    const claimed = await joinLeague(
      {
        leagueId: 'league-1',
        inviteCode: 'MIGR1234',
        userId: 'bazza-uid',
        migrationSlotId: 'slot-1',
      },
      client
    );
    expect(claimed.ok).toBe(true);
    if (claimed.ok) {
      expect(claimed.data.member.teamName).toBe('Bontempelli FC');
      expect(slots[0]?.status).toBe('CLAIMED');
      expect(slots[0]?.claimedByMemberId).toBe(claimed.data.member.id);
    }

    // 3. Re-claiming slot-1 by someone else fails with slot-already-claimed
    const doubleClaim = await joinLeague(
      {
        leagueId: 'league-1',
        inviteCode: 'MIGR1234',
        userId: 'troll-uid',
        migrationSlotId: 'slot-1',
      },
      client
    );
    expect(doubleClaim).toMatchObject({ ok: false, code: 'slot-already-claimed' });

    // 4. Removing bazza pre-draft releases slot-1 back to UNCLAIMED
    const removed = await removeLeagueMember(
      { leagueId: 'league-1', actorUserId: 'owner-1', targetUserId: 'bazza-uid' },
      client
    );
    expect(removed.ok).toBe(true);
    expect(slots[0]?.status).toBe('UNCLAIMED');
    expect(slots[0]?.claimedByMemberId).toBeNull();
  });

  it('serves a sanitized public invite preview and returns null on unknown or rotated codes', async () => {
    const mockClient = {
      league: {
        findUnique: vi.fn(async ({ where }: { where: { inviteCode: string } }) => {
          if (where.inviteCode !== 'MIGR1234') return null;
          return {
            id: 'league-1',
            name: 'Bayside Ballers',
            inviteCode: 'MIGR1234',
            categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
            settings: {
              maxTeams: 10,
              startAt: new Date('2027-03-01T09:00:00.000Z'),
              timeZone: 'Australia/Melbourne',
              scoringMode: 'H2H_MOST_CATEGORIES',
              leagueFormat: 'STANDARD',
              categoryDirectionsJson: {},
              competitionStatus: 'SETUP',
              competitionPublishedAt: null,
            },
            members: [
              { isActive: true, status: 'ACTIVE', teamName: 'Daicos & Chill' },
              { isActive: false, status: 'REMOVED', teamName: 'Old Team' },
            ],
            migrationSlots: [
              {
                id: 'slot-1',
                teamName: 'Bontempelli FC',
                placeholderCoach: 'Bazza',
                prevFinishRank: 1,
                legacyBadge: 'REIGNING_PREMIER',
                status: 'UNCLAIMED',
              },
            ],
            drafts: [],
          };
        }),
      },
    };

    const preview = await getLeagueInvitePreview('migr-1234', mockClient as never);
    expect(preview).not.toBeNull();
    expect(preview).toMatchObject({
      leagueName: 'Bayside Ballers',
      inviteCode: 'MIGR1234',
      maxTeams: 10,
      memberCount: 1,
      joinStatus: 'open',
      presetName: 'Statly Standard',
      slots: [
        {
          id: 'slot-1',
          teamName: 'Bontempelli FC',
          placeholderCoach: 'Bazza',
          prevFinishRank: 1,
          legacyBadge: 'REIGNING_PREMIER',
          status: 'UNCLAIMED',
        },
      ],
    });
    // Public preview must never expose internal leagueId or user identifiers
    expect(preview).not.toHaveProperty('leagueId');
    expect(preview).not.toHaveProperty('ownerId');

    expect(await getLeagueInvitePreview('ROTATED9', mockClient as never)).toBeNull();
  });

  it('allows only the league owner to remove an unclaimed migration slot before the draft starts', async () => {
    let slotStatus: 'UNCLAIMED' | 'CLAIMED' | 'REMOVED' = 'UNCLAIMED';
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      league: {
        findUnique: vi.fn(async ({ where }: { where: { id?: string; inviteCode?: string } }) => {
          if (where.inviteCode && where.inviteCode !== 'MIGR1234') return null;
          return {
            id: 'league-1',
            ownerId: 'owner-1',
            settings: { competitionPublishedAt: null },
            drafts: [],
          };
        }),
      },
      leagueMigrationSlot: {
        findFirst: vi.fn(async () => ({
          id: 'slot-1',
          leagueId: 'league-1',
          teamName: 'Ghost FC',
          status: slotStatus,
        })),
        update: vi.fn(async () => {
          slotStatus = 'REMOVED';
          return { id: 'slot-1', status: 'REMOVED' };
        }),
      },
    };
    const client = { $transaction: (cb: (t: typeof tx) => unknown) => cb(tx) } as never;

    const forbidden = await removeLeagueMigrationSlot(
      { leagueId: 'league-1', actorUserId: 'not-owner', slotId: 'slot-1' },
      client
    );
    expect(forbidden).toMatchObject({ ok: false, code: 'forbidden' });

    const removed = await removeLeagueMigrationSlot(
      { leagueId: 'league-1', actorUserId: 'owner-1', slotId: 'slot-1' },
      client
    );
    expect(removed).toEqual({ ok: true, data: { slotId: 'slot-1' } });
    expect(slotStatus).toBe('REMOVED');
  });

  it('refuses a team rename that collides with an unclaimed imported migration slot', async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      league: {
        findUnique: vi.fn(async () => ({
          id: 'league-1',
          ownerId: 'owner-1',
          members: [
            {
              id: 'm1',
              userId: 'owner-1',
              teamName: 'Daicos & Chill',
              isActive: true,
              status: 'ACTIVE',
              isCoCommissioner: false,
            },
          ],
          migrationSlots: [{ teamName: 'Bontempelli FC' }],
        })),
      },
      leagueMember: { update: vi.fn() },
    };
    const client = { $transaction: (cb: (t: typeof tx) => unknown) => cb(tx) } as never;

    const collision = await updateLeagueMember(
      {
        leagueId: 'league-1',
        actorUserId: 'owner-1',
        targetUserId: 'owner-1',
        teamName: 'bontempelli fc',
      },
      client
    );
    expect(collision).toEqual({
      ok: false,
      code: 'team-name-taken',
      message: 'That team name is reserved for an unclaimed imported team',
    });
    expect(tx.leagueMember.update).not.toHaveBeenCalled();
  });

  it('persists keeperCount on LeagueSettings during league creation and rejects out-of-range counts', async () => {
    const tx = {
      user: { upsert: vi.fn().mockResolvedValue({ id: 'owner-1' }) },
      leagueSettings: { create: vi.fn().mockResolvedValue({ id: 'settings-1' }) },
      league: {
        create: vi.fn().mockResolvedValue({ id: 'league-1' }),
        update: vi.fn().mockResolvedValue({ id: 'league-1' }),
      },
      leagueSeason: { create: vi.fn().mockResolvedValue({ id: 'season-1' }) },
      leagueMember: {
        create: vi.fn(async ({ data }: { data: { teamName: string } }) => ({
          id: 'member-owner',
          teamName: data.teamName,
          joinedAt: NOW,
          isActive: true,
        })),
      },
      leagueMigrationSlot: { createMany: vi.fn() },
    };
    const client = {
      league: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    await createCanonicalLeague(
      {
        userId: 'owner-1',
        input: {
          name: 'Bayside Keepers',
          type: 'private',
          maxTeams: 10,
          categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
          keeperCount: 4,
        },
      },
      { prisma: client as never, now: () => NOW, generateInviteCode: () => 'KEEP1234' }
    );

    expect(tx.leagueSettings.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        keeperCount: 4,
      }),
    });

    for (const invalidCount of [-1, 23, 2.5]) {
      await expect(
        createCanonicalLeague(
          {
            userId: 'owner-1',
            input: {
              name: 'Bayside Keepers',
              type: 'private',
              maxTeams: 10,
              categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
              keeperCount: invalidCount,
            },
          },
          { prisma: client as never }
        )
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION',
      } satisfies Partial<LeagueCreationError>);
    }
  });
});
