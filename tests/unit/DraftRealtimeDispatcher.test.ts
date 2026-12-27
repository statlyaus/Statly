import { beforeEach, describe, expect, it, vi } from 'vitest';

const { draftPubSub } = vi.hoisted(() => ({
  draftPubSub: {
    start: vi.fn(),
    publish: vi.fn(),
  },
}));

vi.mock('@/services/realtime/pubsub', () => ({
  draftPubSub,
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { DraftRealtimeDispatcher } from '@/server/draft/services/DraftRealtimeDispatcher';

function attachSocketRecorder(dispatcher: DraftRealtimeDispatcher) {
  const emit = vi.fn();
  const to = vi.fn(() => ({ emit }));
  dispatcher.attachSocketServer({ local: { to } } as any);
  return { emit, to };
}

function emittedDeltas(emit: ReturnType<typeof vi.fn>) {
  return emit.mock.calls.filter(([event]) => event === 'draft:delta').map(([, payload]) => payload);
}

describe('DraftRealtimeDispatcher canonical clock deltas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    draftPubSub.start.mockResolvedValue(undefined);
    draftPubSub.publish.mockResolvedValue(undefined);
  });

  it('publishes authoritative state with its persisted pause clock and revision', async () => {
    const dispatcher = new DraftRealtimeDispatcher();
    const { emit } = attachSocketRecorder(dispatcher);

    await dispatcher.publishState({
      leagueId: 'league-1',
      draftId: 'draft-1',
      throughSequence: 4,
      status: 'PAUSED',
      clock: {
        status: 'PAUSED',
        revision: 7,
        durationSeconds: 120,
        serverNow: '2026-06-07T00:01:00.000Z',
        remainingSeconds: 37,
      },
      currentPick: {
        userId: 'user-1',
        memberId: 'member-1',
        pickNumber: 3,
        round: 1,
        slot: 1,
        expiresAt: new Date('2026-06-07T00:00:30.000Z'),
        startedAt: new Date('2026-06-07T00:00:00.000Z'),
      },
      picks: [],
      participants: [
        {
          userId: 'user-1',
          memberId: 'member-1',
          displayName: 'Tester',
          draftOrder: 1,
          isOnline: true,
          lastActivity: new Date('2026-06-07T00:01:00.000Z'),
        },
      ],
      timerSettings: {
        durationSeconds: 120,
        pausedTimeRemaining: 37,
      },
      draftSettings: {
        totalRounds: 1,
        totalTeams: 1,
        draftType: 'SNAKE',
        pickTimeLimit: 120,
      },
      paused: true,
      createdAt: new Date('2026-06-07T00:00:00.000Z'),
      updatedAt: new Date('2026-06-07T00:01:00.000Z'),
      lastActivity: new Date('2026-06-07T00:01:00.000Z'),
    });

    expect(emittedDeltas(emit)[0]).toMatchObject({
      type: 'STATE_PATCH',
      revision: 7,
      ts: Date.parse('2026-06-07T00:01:00.000Z'),
      payload: {
        draft: { status: 'PAUSED' },
        liveState: {
          revision: 7,
          clock: {
            status: 'PAUSED',
            revision: 7,
            remainingSeconds: 37,
          },
        },
      },
    });
    expect(draftPubSub.publish).toHaveBeenCalledWith(
      'draft-1',
      'draft:state',
      expect.objectContaining({ revision: 7, serverNow: '2026-06-07T00:01:00.000Z' })
    );
  });

  it('turns a persisted resume payload into an immediate revisioned LIVE clock delta', async () => {
    const dispatcher = new DraftRealtimeDispatcher();
    const { emit } = attachSocketRecorder(dispatcher);

    await dispatcher.publishDraftEvent('draft-1', 'draft:resumed', {
      status: 'LIVE',
      schedulingVersion: 8,
      durationSeconds: 120,
      serverNow: '2026-06-07T00:02:00.000Z',
      pickStartedAt: '2026-06-07T00:02:00.000Z',
      pickDeadlineAt: '2026-06-07T00:02:37.000Z',
      pausedRemainingSeconds: null,
    });

    expect(emittedDeltas(emit)[0]).toEqual({
      type: 'STATE_PATCH',
      revision: 8,
      ts: Date.parse('2026-06-07T00:02:00.000Z'),
      payload: {
        draft: {
          status: 'LIVE',
          pickDeadlineAt: '2026-06-07T00:02:37.000Z',
        },
        liveState: {
          revision: 8,
          clock: {
            status: 'LIVE',
            revision: 8,
            durationSeconds: 120,
            serverNow: '2026-06-07T00:02:00.000Z',
            startedAt: '2026-06-07T00:02:00.000Z',
            deadlineAt: '2026-06-07T00:02:37.000Z',
          },
        },
      },
    });
  });

  it('sends a draft event to both draft rooms in one broadcast', async () => {
    const dispatcher = new DraftRealtimeDispatcher();
    const { to, emit } = attachSocketRecorder(dispatcher);

    await dispatcher.publishDraftEvent('draft-1', 'draft:paused', {
      status: 'PAUSED',
      schedulingVersion: 9,
      durationSeconds: 120,
      serverNow: '2026-06-07T00:03:00.000Z',
      pickStartedAt: null,
      pickDeadlineAt: null,
      pausedRemainingSeconds: 45,
    });

    expect(to).toHaveBeenCalledWith(['draft-1', 'draft:draft-1']);
    expect(to).not.toHaveBeenCalledWith('draft-1');
    expect(to).not.toHaveBeenCalledWith('draft:draft-1');
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(
      'draft:delta',
      expect.objectContaining({ type: 'STATE_PATCH' })
    );
  });

  it('retries subscription startup after a transient Redis failure', async () => {
    const dispatcher = new DraftRealtimeDispatcher();
    draftPubSub.start
      .mockRejectedValueOnce(new Error('redis unavailable'))
      .mockResolvedValueOnce(undefined);

    await expect(dispatcher.startSubscription()).rejects.toThrow('redis unavailable');
    await expect(dispatcher.startSubscription()).resolves.toBeUndefined();
    await dispatcher.startSubscription();

    expect(draftPubSub.start).toHaveBeenCalledTimes(2);
  });
});

function fakeSocket(userId: string, rooms: string[]) {
  const socket = {
    data: { userId, draftId: 'draft-1' } as Record<string, unknown>,
    rooms: new Set(rooms),
    leave: vi.fn(async (room: string) => {
      socket.rooms.delete(room);
    }),
    emit: vi.fn(),
  };
  return socket;
}

function attachSocketDirectory(dispatcher: DraftRealtimeDispatcher, sockets: unknown[]) {
  const fetchSockets = vi.fn(async () => sockets);
  dispatcher.attachSocketServer({
    local: { fetchSockets, to: vi.fn(() => ({ emit: vi.fn() })) },
  } as any);
  return { fetchSockets };
}

describe('DraftRealtimeDispatcher removed member eviction', () => {
  const leagueOneRooms = [
    'draft-1',
    'draft:draft-1',
    'social:league:league-1:season:season-1',
    'social:league:league-1:season:season-0',
  ];
  const otherLeagueRooms = ['draft-2', 'draft:draft-2', 'social:league:league-2:season:season-9'];

  beforeEach(() => {
    vi.clearAllMocks();
    draftPubSub.start.mockResolvedValue(undefined);
    draftPubSub.publish.mockResolvedValue(undefined);
  });

  it("evicts only the removed user's sockets, and only from that league's rooms", async () => {
    const dispatcher = new DraftRealtimeDispatcher();
    const removedTab = fakeSocket('removed-user', [
      'socket-a',
      ...leagueOneRooms,
      ...otherLeagueRooms,
    ]);
    const removedOtherTab = fakeSocket('removed-user', [
      'socket-b',
      'social:league:league-1:season:season-1',
    ]);
    const stayingMember = fakeSocket('staying-user', ['socket-c', ...leagueOneRooms]);
    attachSocketDirectory(dispatcher, [removedTab, removedOtherTab, stayingMember]);

    await dispatcher.publishMemberRemoved({
      draftId: 'draft-1',
      leagueId: 'league-1',
      userId: 'removed-user',
    });

    expect([...removedTab.rooms].sort()).toEqual(['socket-a', ...otherLeagueRooms].sort());
    expect([...removedOtherTab.rooms]).toEqual(['socket-b']);
    expect([...stayingMember.rooms]).toEqual(['socket-c', ...leagueOneRooms]);
    expect(removedTab.data.draftId).toBeUndefined();
    for (const socket of [removedTab, removedOtherTab]) {
      expect(socket.emit).toHaveBeenCalledWith('league:membership-removed', {
        leagueId: 'league-1',
        draftId: 'draft-1',
      });
    }
    expect(stayingMember.emit).not.toHaveBeenCalled();
    expect(stayingMember.leave).not.toHaveBeenCalled();
    expect(draftPubSub.publish).toHaveBeenCalledWith('draft-1', 'draft:member-removed', {
      leagueId: 'league-1',
      userId: 'removed-user',
    });
  });

  it('evicts on another instance when the removal arrives over draft pub/sub', async () => {
    const dispatcher = new DraftRealtimeDispatcher();
    const removedTab = fakeSocket('removed-user', ['socket-a', ...leagueOneRooms]);
    attachSocketDirectory(dispatcher, [removedTab]);
    await dispatcher.startSubscription();
    const onEvent = draftPubSub.start.mock.calls[0]?.[0];

    onEvent({
      v: 1,
      event: 'draft:member-removed',
      draftId: 'draft-1',
      payload: { leagueId: 'league-1', userId: 'removed-user' },
      instanceId: 'web-1',
      ts: Date.now(),
    });

    await vi.waitFor(() => expect([...removedTab.rooms]).toEqual(['socket-a']));
    expect(removedTab.emit).toHaveBeenCalledWith('league:membership-removed', {
      leagueId: 'league-1',
      draftId: 'draft-1',
    });
  });

  it('ignores a removal envelope without a user and league', async () => {
    const dispatcher = new DraftRealtimeDispatcher();
    const socket = fakeSocket('removed-user', ['socket-a', ...leagueOneRooms]);
    const { fetchSockets } = attachSocketDirectory(dispatcher, [socket]);

    await dispatcher.publishMemberRemoved({
      draftId: 'draft-1',
      leagueId: '',
      userId: 'removed-user',
    });

    expect(fetchSockets).not.toHaveBeenCalled();
    expect(socket.leave).not.toHaveBeenCalled();
    expect(draftPubSub.publish).not.toHaveBeenCalled();
  });
});
