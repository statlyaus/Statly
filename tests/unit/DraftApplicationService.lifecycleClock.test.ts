import { DraftDirection, DraftStatus } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { draftRepository } = vi.hoisted(() => ({
  draftRepository: {
    transaction: vi.fn(),
    findDraftLeagueId: vi.fn(),
    getDraftAggregate: vi.fn(),
    updateDraftLobbyState: vi.fn(),
    transitionDraftClock: vi.fn(),
    createDraftEvents: vi.fn(),
    findDraftScheduleById: vi.fn(),
  },
}));

vi.mock('@/server/draft/repository/DraftRepository', () => ({ draftRepository }));
vi.mock('@/server/rosters/RosterProjectionService', () => ({
  RosterProjectionService: class {
    projectDraftInTx = vi.fn();
  },
}));

import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';

function aggregate(overrides: Record<string, unknown> = {}) {
  return {
    id: 'draft-1',
    leagueId: 'league-1',
    status: DraftStatus.LIVE,
    currentPick: 1,
    totalPicks: 2,
    round: 1,
    direction: DraftDirection.FORWARD,
    startedAt: new Date('2026-06-07T00:00:00.000Z'),
    completedAt: null,
    pickStartedAt: new Date('2026-06-07T00:00:00.000Z'),
    pickDeadlineAt: new Date('2026-06-07T00:01:07.000Z'),
    pausedRemainingSeconds: null,
    clockDurationSeconds: 120,
    schedulingVersion: 4,
    eventSequence: 0,
    settings: {
      rosterSize: 1,
      benchSize: 0,
      pickSeconds: 120,
      allowAutoPick: true,
      selectedCategories: ['goals'],
      positionLimits: {},
      autoPickRules: {},
      draftType: 'SNAKE',
    },
    participants: [
      {
        memberId: 'member-1',
        userId: 'owner-1',
        slot: 1,
        displayName: 'Owner',
        role: 'OWNER',
      },
      // A draft needs four teams to start (MIN_LEAGUE_TEAMS).
      ...['a', 'b', 'c'].map((key, index) => ({
        memberId: `member-${key}`,
        userId: `drafter-${key}`,
        slot: index + 2,
        displayName: `Drafter ${key}`,
        role: 'MANAGER',
      })),
    ],
    managerUserIds: ['owner-1'],
    picks: [],
    ...overrides,
  };
}

// startDraft reads the league format and members inside the transaction: a standard league whose
// active members match the draft order, and a player pool to draft from.
const tx = {
  $queryRaw: vi.fn().mockResolvedValue([]),
  player: { count: vi.fn().mockResolvedValue(500) },
  league: {
    findUnique: vi.fn().mockResolvedValue({
      settings: { leagueFormat: 'STANDARD', bloodsuckerMemberId: null },
      members: ['member-1', 'member-a', 'member-b', 'member-c'].map((id) => ({
        id,
        isActive: true,
        status: 'ACTIVE',
      })),
    }),
  },
};

describe('DraftApplicationService lifecycle clock outbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-07T00:00:30.000Z'));
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.findDraftLeagueId.mockResolvedValue('league-1');
    draftRepository.updateDraftLobbyState.mockResolvedValue({ count: 1 });
    draftRepository.transitionDraftClock.mockImplementation(async (_tx, input) => ({
      count: 1,
      schedulingVersion: input.currentSchedulingVersion + 1,
      events: input.events.map((event: Record<string, unknown>, index: number) => ({
        id: `event-${index + 1}`,
        ...event,
      })),
    }));
    draftRepository.createDraftEvents.mockImplementation(async (_tx, events) =>
      events.map((event: Record<string, unknown>, index: number) => ({
        id: `event-${index + 1}`,
        ...event,
      }))
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('persists a complete revisioned LIVE clock when a draft starts', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(
      aggregate({
        status: DraftStatus.SCHEDULED,
        startedAt: null,
        pickStartedAt: null,
        pickDeadlineAt: null,
      })
    );
    const service = new DraftApplicationService();

    const result = await service.startDraft({
      draftId: 'draft-1',
      actorUserId: 'owner-1',
    });

    expect(result.data).toMatchObject({
      status: DraftStatus.LIVE,
      startedAt: '2026-06-07T00:00:30.000Z',
      pickDeadlineAt: '2026-06-07T00:02:30.000Z',
      schedulingVersion: 5,
    });
    expect(draftRepository.transitionDraftClock).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        status: DraftStatus.LIVE,
        clockDurationSeconds: 120,
        events: [
          expect.objectContaining({
            event: 'draft:started',
            publishState: true,
            payload: {
              status: DraftStatus.LIVE,
              schedulingVersion: 5,
              durationSeconds: 120,
              serverNow: '2026-06-07T00:00:30.000Z',
              pickStartedAt: '2026-06-07T00:00:30.000Z',
              pickDeadlineAt: '2026-06-07T00:02:30.000Z',
              pausedRemainingSeconds: null,
            },
          }),
        ],
      })
    );
  });

  it('persists the exact paused remainder and next scheduling revision', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(aggregate());
    const service = new DraftApplicationService();

    const result = await service.pauseDraft({ draftId: 'draft-1', actorUserId: 'owner-1' });

    expect(result.data).toMatchObject({
      status: DraftStatus.PAUSED,
      pausedAt: '2026-06-07T00:00:30.000Z',
      pausedRemainingSeconds: 37,
      schedulingVersion: 5,
    });
    expect(draftRepository.transitionDraftClock).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        status: DraftStatus.PAUSED,
        pausedRemainingSeconds: 37,
        events: [
          expect.objectContaining({
            event: 'draft:paused',
            publishState: true,
            payload: {
              status: DraftStatus.PAUSED,
              schedulingVersion: 5,
              durationSeconds: 120,
              serverNow: '2026-06-07T00:00:30.000Z',
              pickStartedAt: null,
              pickDeadlineAt: null,
              pausedRemainingSeconds: 37,
            },
          }),
        ],
      })
    );
  });

  it('persists the resumed deadline from the frozen remainder without a Redis dependency', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(
      aggregate({
        status: DraftStatus.PAUSED,
        pickStartedAt: null,
        pickDeadlineAt: null,
        pausedRemainingSeconds: 37,
        schedulingVersion: 5,
      })
    );
    const service = new DraftApplicationService();

    const result = await service.resumeDraft({ draftId: 'draft-1', actorUserId: 'owner-1' });

    expect(result.data).toMatchObject({
      status: DraftStatus.LIVE,
      resumedAt: '2026-06-07T00:00:30.000Z',
      pickDeadlineAt: '2026-06-07T00:01:07.000Z',
      schedulingVersion: 6,
    });
    expect(draftRepository.transitionDraftClock).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        status: DraftStatus.LIVE,
        clockDurationSeconds: 37,
        events: [
          expect.objectContaining({
            event: 'draft:resumed',
            publishState: true,
            payload: {
              status: DraftStatus.LIVE,
              schedulingVersion: 6,
              durationSeconds: 37,
              serverNow: '2026-06-07T00:00:30.000Z',
              pickStartedAt: '2026-06-07T00:00:30.000Z',
              pickDeadlineAt: '2026-06-07T00:01:07.000Z',
              pausedRemainingSeconds: null,
            },
          }),
        ],
      })
    );
  });

  it('refuses to start a draft with fewer than four teams', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(
      aggregate({
        status: DraftStatus.SCHEDULED,
        participants: aggregate().participants.slice(0, 3),
      })
    );

    await expect(
      new DraftApplicationService().startDraft({ draftId: 'draft-1', actorUserId: 'owner-1' })
    ).rejects.toThrow('bad_request:At least 4 teams are required to run a draft.');
  });

  it('refuses start, pause and resume from a league member who is not the owner', async () => {
    const withMember = {
      participants: [
        ...aggregate().participants,
        {
          memberId: 'member-2',
          userId: 'manager-2',
          slot: 2,
          displayName: 'Manager',
          role: 'MANAGER',
        },
      ],
    };
    const service = new DraftApplicationService();

    draftRepository.getDraftAggregate.mockResolvedValue(
      aggregate({ ...withMember, status: DraftStatus.SCHEDULED })
    );
    await expect(
      service.startDraft({ draftId: 'draft-1', actorUserId: 'manager-2' })
    ).rejects.toThrow('forbidden:');

    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(withMember));
    await expect(
      service.pauseDraft({ draftId: 'draft-1', actorUserId: 'manager-2' })
    ).rejects.toThrow('forbidden:');

    draftRepository.getDraftAggregate.mockResolvedValue(
      aggregate({ ...withMember, status: DraftStatus.PAUSED, pausedRemainingSeconds: 37 })
    );
    await expect(
      service.resumeDraft({ draftId: 'draft-1', actorUserId: 'manager-2' })
    ).rejects.toThrow('forbidden:');
    expect(draftRepository.transitionDraftClock).not.toHaveBeenCalled();
  });

  it('lets a commissioner outside the draft order pause and resume, but never pick', async () => {
    // The Bloodsucker is left out of the order (#1279) yet may be the commissioner.
    const outsideOrder = { managerUserIds: ['bloodsucker-commish'] };
    const service = new DraftApplicationService();

    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(outsideOrder));
    await expect(
      service.pauseDraft({ draftId: 'draft-1', actorUserId: 'bloodsucker-commish' })
    ).resolves.toMatchObject({ data: { status: DraftStatus.PAUSED } });

    draftRepository.getDraftAggregate.mockResolvedValue(
      aggregate({ ...outsideOrder, status: DraftStatus.PAUSED, pausedRemainingSeconds: 37 })
    );
    await expect(
      service.resumeDraft({ draftId: 'draft-1', actorUserId: 'bloodsucker-commish' })
    ).resolves.toMatchObject({ data: { status: DraftStatus.LIVE } });

    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(outsideOrder));
    await expect(
      service.makePick({
        draftId: 'draft-1',
        playerId: 'player-1',
        actorUserId: 'bloodsucker-commish',
      })
    ).rejects.toThrow('forbidden:Not a member of this league');
  });

  describe('openScheduledLobby', () => {
    const scheduledStartAt = new Date('2026-06-07T00:30:00.000Z');

    function scheduledDraft(overrides: Record<string, unknown> = {}) {
      return {
        id: 'draft-1',
        leagueId: 'league-1',
        status: DraftStatus.SCHEDULED,
        lobbyStatus: 'CLOSED',
        lobbyOpenAt: null,
        currentPick: 1,
        schedulingVersion: 4,
        clockDurationSeconds: null,
        league: { settings: { startAt: scheduledStartAt, pickSeconds: 90 } },
        ...overrides,
      };
    }

    it('writes one sequenced outbox event in the transaction that opens the lobby', async () => {
      draftRepository.findDraftScheduleById.mockResolvedValue(scheduledDraft());
      const service = new DraftApplicationService();

      const result = await service.openScheduledLobby({ draftId: 'draft-1', leagueId: 'league-1' });

      expect(draftRepository.updateDraftLobbyState).toHaveBeenCalledWith(tx, {
        draftId: 'draft-1',
        fromStatus: DraftStatus.SCHEDULED,
        expectedLobbyStatus: 'CLOSED',
        toLobbyStatus: 'COUNTDOWN',
        lobbyOpenAt: new Date('2026-06-07T00:00:30.000Z'),
      });
      expect(draftRepository.createDraftEvents).toHaveBeenCalledTimes(1);
      expect(draftRepository.createDraftEvents).toHaveBeenCalledWith(tx, [
        {
          draftId: 'draft-1',
          leagueId: 'league-1',
          event: 'draft:lobby-opened',
          payload: {
            status: 'COUNTDOWN',
            schedulingVersion: 4,
            durationSeconds: 90,
            serverNow: '2026-06-07T00:00:30.000Z',
            lobbyOpenAt: '2026-06-07T00:00:30.000Z',
            scheduledStartAt: '2026-06-07T00:30:00.000Z',
          },
          publishState: true,
          clockRevision: 4,
        },
      ]);
      // Opening the lobby does not move the clock, so the state revision stays where it was.
      expect(draftRepository.transitionDraftClock).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        draftId: 'draft-1',
        events: ['draft:lobby-opened'],
        publishState: true,
        outboxEventIds: ['event-1'],
        data: { lobbyStatus: 'COUNTDOWN', scheduledStartAt: '2026-06-07T00:30:00.000Z' },
      });
    });

    it('writes no second event when the lobby is already open', async () => {
      draftRepository.findDraftScheduleById.mockResolvedValue(
        scheduledDraft({
          lobbyStatus: 'COUNTDOWN',
          lobbyOpenAt: new Date('2026-06-07T00:00:00.000Z'),
        })
      );
      const service = new DraftApplicationService();

      const result = await service.openScheduledLobby({ draftId: 'draft-1', leagueId: 'league-1' });

      expect(draftRepository.updateDraftLobbyState).not.toHaveBeenCalled();
      expect(draftRepository.createDraftEvents).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        publishState: false,
        outboxEventIds: [],
        data: { noOp: true, lobbyStatus: 'COUNTDOWN' },
      });
    });

    it('writes no event when another opener changed the lobby first', async () => {
      draftRepository.findDraftScheduleById.mockResolvedValue(scheduledDraft());
      draftRepository.updateDraftLobbyState.mockResolvedValue({ count: 0 });
      const service = new DraftApplicationService();

      await expect(
        service.openScheduledLobby({ draftId: 'draft-1', leagueId: 'league-1' })
      ).rejects.toThrow('conflict:Draft lobby state changed');
      expect(draftRepository.createDraftEvents).not.toHaveBeenCalled();
    });
  });
});
