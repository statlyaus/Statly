import {
  DraftDirection,
  DraftStatus,
  DraftType,
  LeagueRole,
  PickOrder,
  WaiverRule,
} from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DraftProjectionService } from '@/server/draft/services/DraftProjectionService';

const prismaMock = vi.hoisted(() => ({
  draft: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
}));

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('DraftProjectionService', () => {
  it('builds a membership-scoped linear room snapshot with persisted order and clock state', async () => {
    prismaMock.draft.findFirst.mockResolvedValue({
      id: 'draft-1',
      leagueId: 'league-1',
      status: DraftStatus.LIVE,
      currentPick: 3,
      totalPicks: 22,
      round: 2,
      direction: DraftDirection.FORWARD,
      schedulingVersion: 7,
      eventSequence: 0,
      lobbyStatus: null,
      pickStartedAt: new Date('2026-06-14T12:00:00.000Z'),
      pickDeadlineAt: new Date('2026-06-14T12:02:00.000Z'),
      pausedRemainingSeconds: null,
      clockDurationSeconds: 120,
      league: {
        name: 'Test AFL Champions League',
        ownerId: 'user-1',
        members: [
          { userId: 'user-1', isCoCommissioner: false, isActive: true, status: 'ACTIVE' },
          { userId: 'user-2', isCoCommissioner: false, isActive: true, status: 'ACTIVE' },
        ],
        settings: {
          pickSeconds: 120,
          draftType: DraftType.LINEAR,
          timeZone: 'Australia/Perth',
        },
      },
      orders: [
        {
          slot: 1,
          memberId: 'member-1',
          member: {
            userId: 'user-1',
            role: LeagueRole.OWNER,
            teamName: 'Robbo Rockers',
            user: {
              id: 'user-1',
              displayName: 'Robert',
              email: 'robert@example.com',
            },
          },
        },
        {
          slot: 2,
          memberId: 'member-2',
          member: {
            userId: 'user-2',
            role: LeagueRole.MANAGER,
            teamName: 'Second Team',
            user: {
              id: 'user-2',
              displayName: 'Second Manager',
              email: 'second@example.com',
            },
          },
        },
      ],
      picks: [],
    });

    const snapshot = await new DraftProjectionService().buildRoomSnapshot('draft-1', 'user-1');

    expect(prismaMock.draft.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'draft-1',
          league: {
            members: {
              some: { userId: 'user-1', isActive: true, status: 'ACTIVE' },
            },
          },
        }),
      })
    );
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      revision: 7,
      state: {
        name: 'Test AFL Champions League',
        status: 'LIVE',
        draftType: 'LINEAR',
        timeZone: 'Australia/Perth',
        onClockMemberId: 'member-1',
        clock: {
          status: 'LIVE',
          revision: 7,
          durationSeconds: 120,
          startedAt: '2026-06-14T12:00:00.000Z',
          deadlineAt: '2026-06-14T12:02:00.000Z',
        },
        participants: [{ id: 'member-1' }, { id: 'member-2' }],
        managerUserIds: ['user-1'],
      },
    });
    expect(prismaMock.draft.findFirst.mock.calls[0]?.[0]?.include).not.toHaveProperty(
      'preDraftQueues'
    );
    // A member row can hold a large uploaded logo, so neither the picks nor the order load it.
    const { picks, orders } = prismaMock.draft.findFirst.mock.calls[0]![0].include;
    for (const member of [picks.include.member, orders.select.member]) {
      expect(member).toHaveProperty('select');
      expect(member.select).not.toHaveProperty('teamLogoUrl');
    }
    expect(snapshot?.state.participants[0]).not.toHaveProperty('queue');
    // The draft always auto-picks on expiry, so the room no longer gets a league switch for it.
    expect(snapshot?.state).not.toHaveProperty('autoPickAllowed');
  });

  it('fails closed without mutating a live room snapshot that lacks persisted clock anchors', async () => {
    const malformedDraft = {
      id: 'draft-1',
      leagueId: 'league-1',
      status: DraftStatus.LIVE,
      currentPick: 1,
      totalPicks: 22,
      round: 1,
      direction: DraftDirection.FORWARD,
      schedulingVersion: 7,
      eventSequence: 0,
      lobbyStatus: null,
      pickStartedAt: null,
      pickDeadlineAt: null,
      pausedRemainingSeconds: null,
      clockDurationSeconds: 120,
      league: {
        name: 'Test AFL Champions League',
        settings: { pickSeconds: 120, draftType: DraftType.SNAKE },
      },
      orders: [
        {
          slot: 1,
          memberId: 'member-1',
          member: {
            userId: 'user-1',
            role: LeagueRole.OWNER,
            teamName: 'Robbo Rockers',
            user: {
              id: 'user-1',
              displayName: 'Robert',
              email: 'robert@example.com',
            },
          },
        },
      ],
      picks: [],
    };
    prismaMock.draft.findFirst.mockResolvedValue(malformedDraft);

    await expect(
      new DraftProjectionService().buildRoomSnapshot('draft-1', 'user-1')
    ).rejects.toThrow('LIVE draft is missing its persisted clock anchors');
    expect(prismaMock.draft.findFirst).toHaveBeenCalledTimes(1);
  });

  it('never mutates a draft clock before membership authorization succeeds', async () => {
    prismaMock.draft.findFirst.mockResolvedValue(null);

    await expect(
      new DraftProjectionService().buildRoomSnapshot('draft-1', 'outsider')
    ).resolves.toBeNull();
    expect(prismaMock.draft.findFirst).toHaveBeenCalledTimes(1);
  });

  it('projects paused drafts with paused remaining time instead of a stale expired deadline', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-14T12:00:00.000Z'));
    prismaMock.draft.findFirst.mockResolvedValue({
      id: 'draft-1',
      leagueId: 'league-1',
      status: DraftStatus.PAUSED,
      currentPick: 2,
      totalPicks: 264,
      round: 1,
      direction: DraftDirection.FORWARD,
      createdAt: new Date('2026-06-14T11:30:00.000Z'),
      startedAt: new Date('2026-06-14T11:45:00.000Z'),
      completedAt: null,
      pickStartedAt: null,
      pickDeadlineAt: null,
      pausedRemainingSeconds: 37,
      clockDurationSeconds: 60,
      schedulingVersion: 8,
      eventSequence: 0,
      lobbyStatus: 'LIVE',
      league: {
        name: 'Test AFL Champions League',
        settings: {
          rosterSize: 18,
          benchSize: 4,
          maxTeams: 12,
          pickSeconds: 60,
          draftType: DraftType.SNAKE,
          pickOrder: PickOrder.RANDOM,
          waiverRule: WaiverRule.ROLLING,
        },
      },
      orders: [
        {
          slot: 1,
          memberId: 'member-1',
          member: {
            userId: 'user-1',
            role: LeagueRole.OWNER,
            user: {
              id: 'user-1',
              displayName: 'Statly Dev Tester',
              email: 'statly@example.com',
            },
          },
        },
        {
          slot: 2,
          memberId: 'member-2',
          member: {
            userId: 'bot-1',
            role: LeagueRole.MANAGER,
            user: {
              id: 'bot-1',
              displayName: 'CPU Team 1',
              email: 'bot@example.com',
            },
          },
        },
      ],
      picks: [],
    });

    const state = await new DraftProjectionService().buildAuthoritativeDraftState('draft-1');

    expect(state?.status).toBe('PAUSED');
    expect(state?.paused).toBe(true);
    expect(state?.timerSettings.pausedTimeRemaining).toBe(37);
    expect(state?.timerSettings).not.toHaveProperty('autopickAfterExpiry');
    expect(state?.participants[0]).not.toHaveProperty('autoPickEnabled');
    expect(state?.clock).toEqual({
      status: 'PAUSED',
      revision: 8,
      durationSeconds: 60,
      serverNow: '2026-06-14T12:00:00.000Z',
      remainingSeconds: 37,
    });
    expect(state?.currentPick.expiresAt.toISOString()).toBe('2026-06-14T11:45:00.000Z');
  });

  it('projects the stored, pool-capped total picks and rounds the draft will actually run', async () => {
    const member = (n: number) => ({
      slot: n,
      memberId: `member-${n}`,
      member: {
        userId: `user-${n}`,
        role: LeagueRole.MANAGER,
        user: { id: `user-${n}`, displayName: `Team ${n}`, email: `t${n}@example.com` },
      },
    });
    prismaMock.draft.findFirst.mockResolvedValue({
      id: 'draft-1',
      leagueId: 'league-1',
      status: DraftStatus.SCHEDULED,
      currentPick: 1,
      // 2 teams x 22 roster spots would be 44 picks; the player pool capped it at 20.
      totalPicks: 20,
      round: 1,
      direction: DraftDirection.FORWARD,
      createdAt: new Date('2026-06-14T11:30:00.000Z'),
      startedAt: null,
      pickStartedAt: null,
      pickDeadlineAt: null,
      pausedRemainingSeconds: null,
      clockDurationSeconds: null,
      schedulingVersion: 1,
      eventSequence: 0,
      lobbyStatus: null,
      league: {
        settings: {
          rosterSize: 18,
          benchSize: 4,
          pickSeconds: 60,
          draftType: DraftType.SNAKE,
        },
      },
      orders: [member(1), member(2)],
      picks: [
        {
          playerId: 'player-1',
          memberId: 'member-1',
          overall: 1,
          round: 1,
          slot: 1,
          auto: false,
          madeAt: new Date('2026-06-14T11:50:00.000Z'),
          member: { userId: 'user-1' },
        },
      ],
    });

    const state = await new DraftProjectionService().buildAuthoritativeDraftState('draft-1');

    expect(state?.draftSettings).toMatchObject({ totalTeams: 2, totalRounds: 10 });
    expect(state?.participants.map(({ displayName }) => displayName)).toEqual(['Team 1', 'Team 2']);
    expect(state?.picks).toEqual([
      {
        playerId: 'player-1',
        userId: 'user-1',
        memberId: 'member-1',
        pickNumber: 1,
        round: 1,
        slot: 1,
        auto: false,
        timestamp: new Date('2026-06-14T11:50:00.000Z'),
      },
    ]);
  });
});
