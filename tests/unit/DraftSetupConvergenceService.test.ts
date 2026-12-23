import {
  DraftDirection,
  DraftStatus,
  DraftType,
  LeagueRole,
  PickOrder,
  WaiverRule,
} from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { ensureLeagueDraftSetupConverged } from '@/server/draft/services/DraftSetupConvergenceService';

vi.mock('@/lib/prisma', () => ({
  prisma: {},
}));

function buildSettings(startAt: Date) {
  return {
    id: 'settings-1',
    rosterSize: 13,
    benchSize: 4,
    maxTeams: 12,
    pickSeconds: 120,
    draftType: DraftType.SNAKE,
    // The slot order; tests/integration/draftOrderRandomisation.test.ts covers the random one.
    pickOrder: PickOrder.MANUAL,
    waiverRule: WaiverRule.ROLLING,
    positionLimitsJson: { DEF: 5, MID: 4, RUC: 1, FWD: 3, BENCH: 4 },
    startAt,
    timeZone: 'Australia/Melbourne',
    locked: false,
  };
}

function buildMembers(count = 2) {
  return Array.from({ length: count }, (_, index) => index + 1).map((slot) => ({
    id: `member-${slot}`,
    leagueId: 'league-1',
    userId: `user-${slot}`,
    role: LeagueRole.MANAGER,
    teamName: `Team ${slot}`,
    draftSlot: slot,
    isActive: true,
    status: 'ACTIVE',
    joinedAt: new Date('2026-05-01T00:00:00.000Z'),
  }));
}

function buildLeagueWithDraft(startAt: Date, memberCount = 2) {
  const members = buildMembers(memberCount);
  const draft = {
    id: 'draft-1',
    leagueId: 'league-1',
    status: DraftStatus.SCHEDULED,
    currentPick: 1,
    totalPicks: 34,
    round: 1,
    direction: DraftDirection.FORWARD,
    createdAt: new Date('2026-05-01T00:00:00.000Z'),
    startedAt: null,
    completedAt: null,
    schedulingVersion: 0,
    lobbyStatus: 'COUNTDOWN',
    lobbyOpenAt: new Date('2026-05-01T00:00:00.000Z'),
    picks: [],
    orders: members.map((member) => ({
      id: `order-${member.id}`,
      draftId: 'draft-1',
      slot: member.draftSlot ?? 1,
      memberId: member.id,
    })),
  };

  return {
    id: 'league-1',
    name: 'AFL Legends',
    inviteCode: '1D3XOXC7',
    ownerId: 'user-1',
    activeSeasonId: 'season-1',
    settingsId: 'settings-1',
    createdAt: new Date('2026-05-01T00:00:00.000Z'),
    settings: buildSettings(startAt),
    members,
    drafts: [draft],
  };
}

describe('ensureLeagueDraftSetupConverged', () => {
  it('creates the missing room and recommends explicit start for an overdue ready draft', async () => {
    const startAt = new Date('2026-05-02T00:00:00.000Z');
    // Four teams: the fewest a draft can start with.
    const members = buildMembers(4);
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      league: {
        findUnique: vi.fn().mockResolvedValue({
          ...buildLeagueWithDraft(startAt, 4),
          members,
          drafts: [],
        }),
      },
      draft: {
        create: vi.fn().mockResolvedValue({
          id: 'draft-1',
          leagueId: 'league-1',
          status: DraftStatus.SCHEDULED,
          currentPick: 1,
          totalPicks: 34,
          round: 1,
          direction: DraftDirection.FORWARD,
          createdAt: new Date('2026-05-02T00:00:00.000Z'),
          startedAt: null,
          completedAt: null,
          schedulingVersion: 0,
          lobbyStatus: 'COUNTDOWN',
          lobbyOpenAt: new Date('2026-05-02T00:05:00.000Z'),
        }),
      },
      draftOrder: {
        create: vi.fn().mockResolvedValue({}),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      leagueMember: { update: vi.fn().mockResolvedValue({}) },
      player: {
        count: vi.fn().mockResolvedValue(100),
        groupBy: vi.fn().mockResolvedValue([
          { position: 'DEF', _count: { _all: 50 } },
          { position: 'MID', _count: { _all: 50 } },
          { position: 'RUC', _count: { _all: 50 } },
          { position: 'FWD', _count: { _all: 50 } },
        ]),
      },
    };

    const client = {
      $transaction: vi.fn((work) => work(tx)),
      league: {
        findUnique: vi.fn().mockResolvedValue(buildLeagueWithDraft(startAt, 4)),
      },
      player: {
        count: vi.fn().mockResolvedValue(100),
        groupBy: vi.fn().mockResolvedValue([
          { position: 'DEF', _count: { _all: 50 } },
          { position: 'MID', _count: { _all: 50 } },
          { position: 'RUC', _count: { _all: 50 } },
          { position: 'FWD', _count: { _all: 50 } },
        ]),
      },
    };
    const readiness = await ensureLeagueDraftSetupConverged({
      prismaClient: client as never,
      leagueId: 'league-1',
      now: new Date('2026-05-02T00:05:00.000Z'),
    });

    expect(tx.draft.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          leagueId: 'league-1',
          status: DraftStatus.SCHEDULED,
          lobbyStatus: 'COUNTDOWN',
        }),
      })
    );
    expect(tx.draftOrder.createMany.mock.calls[0][0].data).toHaveLength(4);
    expect(readiness.recommendedAction).toBe('AWAIT_EXPLICIT_START');
    expect(readiness.lifecycle.canEnterRoom).toBe(true);
  });

  it('updates an existing draft totalPicks when roster settings change', async () => {
    const startAt = new Date('2026-05-02T00:00:00.000Z');
    const members = buildMembers();
    const staleDraft = {
      ...buildLeagueWithDraft(startAt).drafts[0],
      totalPicks: 2,
      orders: members.map((member) => ({
        id: `order-${member.id}`,
        draftId: 'draft-1',
        slot: member.draftSlot ?? 1,
        memberId: member.id,
      })),
    };
    const convergedLeague = {
      ...buildLeagueWithDraft(startAt),
      settings: {
        ...buildSettings(startAt),
        rosterSize: 2,
        benchSize: 0,
        positionLimitsJson: { DEF: 2, MID: 0, RUC: 0, FWD: 0, BENCH: 0 },
      },
      members,
      drafts: [{ ...staleDraft, totalPicks: 4 }],
    };
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      league: {
        findUnique: vi.fn().mockResolvedValue({
          ...convergedLeague,
          drafts: [staleDraft],
        }),
      },
      draft: {
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      draftOrder: {
        create: vi.fn(),
        deleteMany: vi.fn(),
      },
      player: {
        count: vi.fn().mockResolvedValue(100),
        groupBy: vi.fn().mockResolvedValue([
          { position: 'DEF', _count: { _all: 50 } },
          { position: 'MID', _count: { _all: 50 } },
          { position: 'RUC', _count: { _all: 50 } },
          { position: 'FWD', _count: { _all: 50 } },
        ]),
      },
    };

    const client = {
      $transaction: vi.fn((work) => work(tx)),
      league: {
        findUnique: vi.fn().mockResolvedValue(convergedLeague),
      },
      player: {
        count: vi.fn().mockResolvedValue(100),
        groupBy: vi.fn().mockResolvedValue([
          { position: 'DEF', _count: { _all: 50 } },
          { position: 'MID', _count: { _all: 50 } },
          { position: 'RUC', _count: { _all: 50 } },
          { position: 'FWD', _count: { _all: 50 } },
        ]),
      },
    };

    const readiness = await ensureLeagueDraftSetupConverged({
      prismaClient: client as never,
      leagueId: 'league-1',
      now: new Date('2026-05-02T00:05:00.000Z'),
    });

    // Fenced on SCHEDULED in the write itself, as well as read under the League row lock.
    expect(tx.draft.updateMany).toHaveBeenCalledWith({
      where: { id: 'draft-1', status: DraftStatus.SCHEDULED },
      data: { totalPicks: 4 },
    });
    expect(tx.draft.update).not.toHaveBeenCalled();
    expect(tx.draftOrder.deleteMany).not.toHaveBeenCalled();
    expect(readiness.totalPicks).toBe(4);
  });

  it('leaves the pick total of a live draft alone when settings or the player pool change', async () => {
    const startAt = new Date('2026-05-02T00:00:00.000Z');
    const league = buildLeagueWithDraft(startAt);
    // A live draft at pick 30 of 34. The pool shrank to 10 players, which would cap the total at
    // the 29 picks already made: currentPick would pass totalPicks and the draft would never end.
    const liveDraft = {
      ...league.drafts[0],
      status: DraftStatus.LIVE,
      currentPick: 30,
      totalPicks: 34,
      startedAt: startAt,
    };
    const { tx, client } = buildConvergenceMocks({ ...league, drafts: [liveDraft] });
    tx.player.count.mockResolvedValue(10);

    await ensureLeagueDraftSetupConverged({
      prismaClient: client as never,
      leagueId: 'league-1',
      now: new Date('2026-05-02T00:05:00.000Z'),
    });

    expect(tx.draft.update).not.toHaveBeenCalled();
    expect(tx.draft.updateMany).not.toHaveBeenCalled();
  });

  it('does not rewrite the draft order of a live draft when the member count drifts', async () => {
    const startAt = new Date('2026-05-02T00:00:00.000Z');
    const league = buildLeagueWithDraft(startAt);
    const liveDraft = {
      ...league.drafts[0],
      status: DraftStatus.LIVE,
      currentPick: 5,
      startedAt: new Date('2026-05-02T00:00:00.000Z'),
      orders: [
        ...league.drafts[0].orders,
        { id: 'order-left', draftId: 'draft-1', slot: 3, memberId: 'member-left' },
      ],
    };
    const { tx, client } = buildConvergenceMocks({ ...league, drafts: [liveDraft] });

    await ensureLeagueDraftSetupConverged({
      prismaClient: client as never,
      leagueId: 'league-1',
      now: new Date('2026-05-02T00:05:00.000Z'),
    });

    expect(tx.draftOrder.deleteMany).not.toHaveBeenCalled();
    expect(tx.draftOrder.create).not.toHaveBeenCalled();
    expect(tx.draft.update).not.toHaveBeenCalled();
  });

  it('rebuilds a scheduled draft order when one member is swapped for another', async () => {
    const startAt = new Date('2026-05-02T00:00:00.000Z');
    const league = buildLeagueWithDraft(startAt);
    // Same count as the stored order, different people: member-2 left, member-3 joined.
    const members = [buildMembers()[0], { ...buildMembers()[1], id: 'member-3', draftSlot: 2 }];
    const { tx, client } = buildConvergenceMocks({ ...league, members });

    await ensureLeagueDraftSetupConverged({
      prismaClient: client as never,
      leagueId: 'league-1',
      now: new Date('2026-05-02T00:05:00.000Z'),
    });

    expect(tx.draftOrder.deleteMany).toHaveBeenCalledWith({ where: { draftId: 'draft-1' } });
    const memberIds = writtenOrder(tx).map((row) => row.memberId);
    expect(memberIds).toEqual(['member-1', 'member-3']);
  });

  it('leaves a declined member with an active flag out of the draft order', async () => {
    const startAt = new Date('2026-05-02T00:00:00.000Z');
    const league = buildLeagueWithDraft(startAt);
    const members = [
      ...buildMembers(),
      {
        ...buildMembers()[0],
        id: 'member-declined',
        userId: 'user-declined',
        draftSlot: 3,
        status: 'declined',
      },
    ];
    const { tx, client } = buildConvergenceMocks({ ...league, members, drafts: [] });

    await ensureLeagueDraftSetupConverged({
      prismaClient: client as never,
      leagueId: 'league-1',
      now: new Date('2026-05-02T00:05:00.000Z'),
    });

    const memberIds = writtenOrder(tx).map((row) => row.memberId);
    expect(memberIds).toEqual(['member-1', 'member-2']);
  });

  it('gives a member without a draft slot a slot no other member holds', async () => {
    const startAt = new Date('2026-05-02T00:00:00.000Z');
    const league = buildLeagueWithDraft(startAt);
    // Postgres sorts NULL draftSlot last, so the owner comes after the joiners, as in the real query.
    const members = [
      { ...buildMembers()[0], id: 'member-joiner-2', draftSlot: 2 },
      { ...buildMembers()[0], id: 'member-joiner-3', draftSlot: 3 },
      { ...buildMembers()[0], id: 'member-owner', draftSlot: null },
    ];
    const { tx, client } = buildConvergenceMocks({ ...league, members, drafts: [] });

    await ensureLeagueDraftSetupConverged({
      prismaClient: client as never,
      leagueId: 'league-1',
      now: new Date('2026-05-02T00:05:00.000Z'),
    });

    // The order follows the slots, numbered 1..n: the owner takes the free slot 1.
    expect(writtenOrder(tx)).toEqual([
      { memberId: 'member-owner', slot: 1 },
      { memberId: 'member-joiner-2', slot: 2 },
      { memberId: 'member-joiner-3', slot: 3 },
    ]);
  });
});

function writtenOrder(tx: {
  draftOrder: { createMany: ReturnType<typeof vi.fn> };
}): Array<{ memberId: string; slot: number }> {
  return (tx.draftOrder.createMany.mock.calls.at(-1)?.[0].data ?? []).map(
    (row: { memberId: string; slot: number }) => ({ memberId: row.memberId, slot: row.slot })
  );
}

function buildConvergenceMocks(league: Record<string, unknown>) {
  const positionCounts = [
    { position: 'DEF', _count: { _all: 50 } },
    { position: 'MID', _count: { _all: 50 } },
    { position: 'RUC', _count: { _all: 50 } },
    { position: 'FWD', _count: { _all: 50 } },
  ];
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    league: { findUnique: vi.fn().mockResolvedValue(league) },
    draft: {
      create: vi
        .fn()
        .mockResolvedValue({ ...buildLeagueWithDraft(new Date()).drafts[0], id: 'draft-new' }),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    draftOrder: {
      create: vi.fn().mockResolvedValue({}),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    leagueMember: { update: vi.fn().mockResolvedValue({}) },
    player: {
      count: vi.fn().mockResolvedValue(100),
      groupBy: vi.fn().mockResolvedValue(positionCounts),
    },
  };
  const client = {
    $transaction: vi.fn((work) => work(tx)),
    league: { findUnique: vi.fn().mockResolvedValue(league) },
    player: {
      count: vi.fn().mockResolvedValue(100),
      groupBy: vi.fn().mockResolvedValue(positionCounts),
    },
  };
  return { tx, client };
}
