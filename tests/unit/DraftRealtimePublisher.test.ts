import { describe, expect, it, vi, beforeEach } from 'vitest';

const {
  draftRepository,
  draftClockCoordinator,
  draftRealtimeDispatcher,
  draftProjectionService,
  publishLeagueSystemMessage,
  incCounter,
  logger,
} = vi.hoisted(() => ({
  draftRepository: {
    transaction: vi.fn(),
    read: vi.fn(),
    listDraftSeasonIds: vi.fn(),
    releaseStaleDraftEventClaims: vi.fn(),
    listPendingDraftEvents: vi.fn(),
    listPendingDraftEventsBatch: vi.fn(),
    claimDraftEvents: vi.fn(),
    listClaimedDraftEvents: vi.fn(),
    markDraftEventsPublished: vi.fn(),
    markDraftEventsFailed: vi.fn(),
  },
  draftRealtimeDispatcher: {
    publishDraftEvent: vi.fn(),
    publishState: vi.fn(),
    publishV2Event: vi.fn(),
  },
  draftClockCoordinator: {
    ensureReady: vi.fn(),
  },
  draftProjectionService: {
    buildAuthoritativeDraftState: vi.fn(),
  },
  publishLeagueSystemMessage: vi.fn(),
  incCounter: vi.fn(),
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/server/metrics', () => ({
  METRICS: {
    draftOutboxFlushes: 'draft_outbox_flushes_total',
    draftOutboxEvents: 'draft_outbox_events_total',
    draftRealtimeStatePreparationRetries: 'draft_realtime_state_preparation_retries_total',
  },
  incCounter,
}));

vi.mock('@/lib/logger', () => ({ logger }));

vi.mock('@/server/draft/repository/DraftRepository', () => ({
  draftRepository,
}));

vi.mock('@/server/draft/services/DraftRealtimeDispatcher', () => ({
  draftRealtimeDispatcher,
}));

vi.mock('@/server/draft/services/DraftClockCoordinator', () => ({
  draftClockCoordinator,
}));

vi.mock('@/server/draft/services/DraftProjectionService', () => ({
  draftProjectionService,
}));

vi.mock('@/server/leagues/social/socialSystemEvents', () => ({
  publishLeagueSystemMessage,
}));

import { DraftRealtimePublisher } from '@/server/draft/services/DraftRealtimePublisher';

function buildPausedState() {
  const now = new Date('2026-06-05T00:00:23.000Z');

  return {
    leagueId: 'league-1',
    draftId: 'draft-1',
    status: 'PAUSED' as const,
    throughSequence: 1,
    clock: {
      status: 'PAUSED' as const,
      revision: 9,
      durationSeconds: 120,
      serverNow: now.toISOString(),
      remainingSeconds: 37,
    },
    currentPick: {
      userId: 'user-1',
      memberId: 'member-1',
      pickNumber: 3,
      round: 1,
      slot: 1,
      expiresAt: now,
      startedAt: now,
    },
    picks: [],
    participants: [],
    timerSettings: {
      durationSeconds: 120,
      pausedTimeRemaining: 37,
    },
    draftSettings: {
      totalRounds: 22,
      totalTeams: 12,
      draftType: 'SNAKE' as const,
      pickTimeLimit: 120,
    },
    paused: true,
    createdAt: now,
    updatedAt: now,
    lastActivity: now,
  };
}

function buildLiveState() {
  const paused = buildPausedState();
  return {
    ...paused,
    status: 'LIVE' as const,
    clock: {
      status: 'LIVE' as const,
      revision: 9,
      durationSeconds: 120,
      serverNow: paused.clock.serverNow,
      startedAt: '2026-06-05T00:00:00.000Z',
      deadlineAt: '2026-06-05T00:02:00.000Z',
    },
    paused: false,
    timerSettings: {
      ...paused.timerSettings,
      pausedTimeRemaining: null,
    },
  };
}

// Every mark reports the rows it updated; by default it owns all of them. A draft with nothing
// pending is the default for the follow-up claim a flush makes after it publishes.
function useRepositoryDefaults() {
  draftRepository.transaction.mockImplementation((work) => work({}));
  draftRepository.listPendingDraftEvents.mockResolvedValue([]);
  draftRepository.markDraftEventsPublished.mockImplementation(
    async (_tx, input: { eventIds: string[] }) => input.eventIds.length
  );
  draftRepository.markDraftEventsFailed.mockImplementation(
    async (_tx, input: { eventIds: string[] }) => input.eventIds.length
  );
  draftClockCoordinator.ensureReady.mockResolvedValue({ receipt: null, repaired: false });
  publishLeagueSystemMessage.mockResolvedValue({});
}

describe('DraftRealtimePublisher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRepositoryDefaults();
  });

  it('publishes nothing when another flush already holds the draft events', async () => {
    draftRepository.listPendingDraftEvents.mockResolvedValue([]);
    draftRepository.listClaimedDraftEvents.mockResolvedValue([
      {
        id: 'event-1',
        draftId: 'draft-1',
        leagueId: 'league-1',
        event: 'draft:paused',
        payload: null,
        publishState: false,
        attempts: 0,
        lastError: null,
        lockedAt: new Date(),
        lockedBy: 'locker-1',
        publishedAt: null,
        createdAt: new Date('2026-06-05T00:00:00.000Z'),
      },
    ] as any);
    const publisher = new DraftRealtimePublisher();

    const state = await publisher.flushPendingDraftEvents('draft-1');

    expect(state).toBeNull();
    expect(draftRepository.claimDraftEvents).not.toHaveBeenCalled();
    expect(draftRepository.listClaimedDraftEvents).not.toHaveBeenCalled();
    expect(draftRealtimeDispatcher.publishDraftEvent).not.toHaveBeenCalled();
    expect(draftRepository.markDraftEventsPublished).not.toHaveBeenCalled();
  });

  it('drains the events claimed by batch flush instead of re-querying unlocked draft events', async () => {
    const events = [
      {
        id: 'event-1',
        draftId: 'draft-1',
        leagueId: 'league-1',
        event: 'draft:paused',
        payload: null,
        publishState: false,
        attempts: 0,
        lastError: null,
        lockedAt: null,
        lockedBy: null,
        publishedAt: null,
        createdAt: new Date('2026-06-05T00:00:00.000Z'),
      },
      {
        id: 'event-2',
        draftId: 'draft-2',
        leagueId: 'league-2',
        event: 'draft:completed',
        payload: null,
        publishState: false,
        attempts: 0,
        lastError: null,
        lockedAt: null,
        lockedBy: null,
        publishedAt: null,
        createdAt: new Date('2026-06-05T00:00:01.000Z'),
      },
    ] as any;

    draftRepository.listPendingDraftEventsBatch.mockResolvedValue(events);
    draftRepository.claimDraftEvents.mockResolvedValue(events.length);
    draftRepository.listClaimedDraftEvents.mockResolvedValue(events);
    const publisher = new DraftRealtimePublisher();
    const flushedCount = await publisher.flushPendingDraftEventsBatch(50);

    expect(flushedCount).toBe(2);
    expect(draftRealtimeDispatcher.publishDraftEvent).toHaveBeenCalledWith(
      'draft-1',
      'draft:paused',
      undefined
    );
    expect(draftRealtimeDispatcher.publishDraftEvent).toHaveBeenCalledWith(
      'draft-2',
      'draft:completed'
    );
    expect(draftRepository.markDraftEventsPublished).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-1', 'event-2'],
        lockerId: expect.any(String),
      }
    );
    expect(draftRepository.markDraftEventsFailed).not.toHaveBeenCalled();
    expect(incCounter).toHaveBeenCalledWith('draft_outbox_flushes_total', 1, {
      source: 'batch',
      outcome: 'success',
    });
    expect(incCounter).toHaveBeenCalledWith('draft_outbox_events_total', 2, {
      outcome: 'published',
    });
  });

  it('keeps a draft event retryable until its social activity is durably created', async () => {
    const event = {
      id: 'event-pick',
      draftId: 'draft-1',
      leagueId: 'league-1',
      event: 'draft:pick-made',
      payload: {
        id: 'pick-1',
        overall: 1,
        member: { displayName: 'Alex' },
        player: { name: 'Taylor' },
      },
      publishState: false,
      attempts: 0,
      lastError: null,
      lockedAt: null,
      lockedBy: null,
      publishedAt: null,
      createdAt: new Date('2026-06-05T00:00:00.000Z'),
    } as any;
    draftRepository.listPendingDraftEventsBatch.mockResolvedValue([event]);
    draftRepository.claimDraftEvents.mockResolvedValue(1);
    draftRepository.listClaimedDraftEvents.mockResolvedValue([event]);
    draftRepository.read.mockImplementation(async (run) => run({}));
    draftRepository.listDraftSeasonIds.mockResolvedValue(new Map([['draft-1', 'season-1']]));
    publishLeagueSystemMessage.mockRejectedValueOnce(new Error('social write unavailable'));

    const publisher = new DraftRealtimePublisher();
    await expect(publisher.flushPendingDraftEventsBatch(50)).rejects.toThrow(
      'social write unavailable'
    );

    // The pick is posted to its draft's season, not to whichever is active when it is retried.
    expect(publishLeagueSystemMessage).toHaveBeenCalledWith(
      expect.objectContaining({ leagueId: 'league-1', seasonId: 'season-1' })
    );
    expect(draftRepository.markDraftEventsPublished).not.toHaveBeenCalled();
    expect(draftRepository.markDraftEventsFailed).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-pick'],
        lockerId: expect.any(String),
        errorMessage: 'social write unavailable',
      }
    );
    expect(incCounter).toHaveBeenCalledWith('draft_outbox_flushes_total', 1, {
      source: 'batch',
      outcome: 'failed',
    });
    expect(incCounter).toHaveBeenCalledWith('draft_outbox_events_total', 1, {
      outcome: 'failed',
    });
    expect(incCounter.mock.invocationCallOrder.at(-1)).toBeLessThan(
      draftRepository.markDraftEventsFailed.mock.invocationCallOrder[0]
    );
  });

  it('forwards the persisted lifecycle clock through an outbox replay', async () => {
    const lifecyclePayload = {
      status: 'PAUSED',
      schedulingVersion: 9,
      durationSeconds: 120,
      serverNow: '2026-06-05T00:00:23.000Z',
      pickStartedAt: null,
      pickDeadlineAt: null,
      pausedRemainingSeconds: 37,
    } as const;
    const event = {
      id: 'event-pause',
      draftId: 'draft-1',
      leagueId: 'league-1',
      event: 'draft:paused',
      payload: lifecyclePayload,
      publishState: true,
      sequence: 1,
      clockRevision: 9,
      attempts: 0,
      lastError: null,
      lockedAt: null,
      lockedBy: null,
      publishedAt: null,
      createdAt: new Date('2026-06-05T00:00:23.000Z'),
    } as any;

    draftRepository.listPendingDraftEventsBatch.mockResolvedValue([event]);
    draftRepository.claimDraftEvents.mockResolvedValue(1);
    draftRepository.listClaimedDraftEvents.mockResolvedValue([event]);
    draftProjectionService.buildAuthoritativeDraftState.mockResolvedValue(buildPausedState());

    const publisher = new DraftRealtimePublisher();
    await expect(publisher.flushPendingDraftEventsBatch(1)).resolves.toBe(1);

    expect(draftRealtimeDispatcher.publishDraftEvent).toHaveBeenCalledWith(
      'draft-1',
      'draft:paused',
      lifecyclePayload
    );
    expect(draftClockCoordinator.ensureReady).toHaveBeenCalledWith('draft-1');
    expect(draftClockCoordinator.ensureReady.mock.invocationCallOrder[0]).toBeLessThan(
      draftProjectionService.buildAuthoritativeDraftState.mock.invocationCallOrder[0]
    );
    expect(
      draftProjectionService.buildAuthoritativeDraftState.mock.invocationCallOrder[0]
    ).toBeLessThan(draftRealtimeDispatcher.publishDraftEvent.mock.invocationCallOrder[0]);
    expect(draftRealtimeDispatcher.publishDraftEvent.mock.invocationCallOrder[0]).toBeLessThan(
      draftRealtimeDispatcher.publishV2Event.mock.invocationCallOrder[0]
    );
    expect(draftRealtimeDispatcher.publishV2Event.mock.invocationCallOrder[0]).toBeLessThan(
      draftRealtimeDispatcher.publishState.mock.invocationCallOrder[0]
    );
    expect(draftRealtimeDispatcher.publishV2Event).toHaveBeenCalledWith(
      expect.objectContaining({
        v: 2,
        eventId: 'event-pause',
        draftId: 'draft-1',
        leagueId: 'league-1',
        event: 'draft:paused',
        sequence: 1,
        stateRevision: 9,
      })
    );
    expect(draftRepository.markDraftEventsPublished).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-pause'],
        lockerId: expect.any(String),
      }
    );
  });

  it('leaves outbox work retryable when expiry reconciliation is temporarily unavailable', async () => {
    const event = {
      id: 'event-resume',
      draftId: 'draft-1',
      leagueId: 'league-1',
      event: 'draft:resumed',
      payload: null,
      publishState: true,
      sequence: 1,
      clockRevision: 9,
      attempts: 0,
      lastError: null,
      lockedAt: null,
      lockedBy: null,
      publishedAt: null,
      createdAt: new Date('2026-06-05T00:00:23.000Z'),
    } as any;
    draftRepository.listPendingDraftEventsBatch.mockResolvedValue([event]);
    draftRepository.claimDraftEvents.mockResolvedValue(1);
    draftRepository.listClaimedDraftEvents.mockResolvedValue([event]);
    draftProjectionService.buildAuthoritativeDraftState.mockResolvedValue({
      draftId: 'draft-1',
    });
    draftClockCoordinator.ensureReady.mockRejectedValueOnce(new Error('redis unavailable'));

    const publisher = new DraftRealtimePublisher();
    await expect(publisher.flushPendingDraftEventsBatch(1)).rejects.toThrow('redis unavailable');

    expect(draftProjectionService.buildAuthoritativeDraftState).not.toHaveBeenCalled();
    expect(draftRealtimeDispatcher.publishDraftEvent).not.toHaveBeenCalled();
    expect(draftRealtimeDispatcher.publishState).not.toHaveBeenCalled();
    expect(draftRepository.markDraftEventsPublished).not.toHaveBeenCalled();
    expect(draftRepository.markDraftEventsFailed).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-resume'],
        lockerId: expect.any(String),
        errorMessage: 'redis unavailable',
      }
    );
  });

  it('counts each concurrent clock transition retry without identity labels', async () => {
    draftClockCoordinator.ensureReady
      .mockResolvedValueOnce({ receipt: { token: { stateRevision: 8 } }, repaired: false })
      .mockResolvedValueOnce({ receipt: { token: { stateRevision: 9 } }, repaired: false });
    draftProjectionService.buildAuthoritativeDraftState.mockResolvedValue(buildLiveState());

    await expect(new DraftRealtimePublisher().publishDraftState('draft-1')).resolves.toMatchObject({
      draftId: 'draft-1',
      status: 'LIVE',
    });

    expect(incCounter).toHaveBeenCalledWith('draft_realtime_state_preparation_retries_total', 1, {
      reason: 'concurrent_clock_transition',
    });
    expect(incCounter).toHaveBeenCalledTimes(1);
  });
});

describe('batch flush isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRepositoryDefaults();
  });

  it('still publishes other drafts when one draft event keeps failing', async () => {
    const event = (id: string, draftId: string, name: string) => ({
      id,
      draftId,
      leagueId: `league-${draftId}`,
      event: name,
      payload: null,
      publishState: false,
      attempts: 3,
      lastError: null,
      lockedAt: null,
      lockedBy: null,
      publishedAt: null,
      createdAt: new Date('2026-06-05T00:00:00.000Z'),
    });
    const events = [
      event('event-bad', 'draft-1', 'draft:paused'),
      event('event-ok', 'draft-2', 'draft:completed'),
    ] as any;
    draftRepository.listPendingDraftEventsBatch.mockResolvedValue(events);
    draftRepository.claimDraftEvents.mockResolvedValue(events.length);
    draftRepository.listClaimedDraftEvents.mockResolvedValue(events);
    draftRealtimeDispatcher.publishDraftEvent.mockRejectedValueOnce(new Error('bad envelope'));

    await expect(new DraftRealtimePublisher().flushPendingDraftEventsBatch(50)).rejects.toThrow(
      'bad envelope'
    );

    expect(draftRepository.markDraftEventsFailed).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-bad'],
        lockerId: expect.any(String),
        errorMessage: 'bad envelope',
      }
    );
    expect(draftRepository.markDraftEventsPublished).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-ok'],
        lockerId: expect.any(String),
      }
    );
  });
});

// Unsequenced (legacy) rows keep these tests about claiming and marking, not v2 envelopes.
function outboxEvent(id: string, draftId = 'draft-1') {
  return {
    id,
    draftId,
    leagueId: `league-${draftId}`,
    event: 'draft:paused',
    payload: null,
    publishState: false,
    sequence: null,
    clockRevision: null,
    attempts: 0,
    lastError: null,
    lockedAt: null,
    lockedBy: null,
    publishedAt: null,
    createdAt: new Date('2026-06-05T00:00:00.000Z'),
  } as any;
}

// Claims return exactly the requested ids, as the repository does for rows this flush locked.
function claimReturnsRequested(events: ReturnType<typeof outboxEvent>[]) {
  draftRepository.claimDraftEvents.mockImplementation(
    async (_tx, input: { eventIds: string[] }) => input.eventIds.length
  );
  draftRepository.listClaimedDraftEvents.mockImplementation(
    async (_tx, input: { eventIds: string[] }) =>
      events.filter((event) => input.eventIds.includes(event.id))
  );
}

describe('draft flushes drain until nothing is pending', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRepositoryDefaults();
  });

  it('publishes an event written during the flush in that same flush', async () => {
    const first = outboxEvent('event-1');
    const second = outboxEvent('event-2');
    claimReturnsRequested([first, second]);
    draftRepository.listPendingDraftEvents
      .mockResolvedValueOnce([first])
      .mockResolvedValueOnce([second])
      .mockResolvedValue([]);

    await new DraftRealtimePublisher().flushPendingDraftEvents('draft-1');

    expect(draftRealtimeDispatcher.publishDraftEvent).toHaveBeenCalledTimes(2);
    expect(
      draftRepository.markDraftEventsPublished.mock.calls.map(([, input]) => input.eventIds)
    ).toEqual([['event-1'], ['event-2']]);
    expect(draftRepository.listPendingDraftEvents).toHaveBeenCalledTimes(3);
  });

  it('drains a command result the same way', async () => {
    const first = outboxEvent('event-1');
    const repaired = { ...outboxEvent('event-2'), event: 'draft:clock-repaired' };
    claimReturnsRequested([first, repaired]);
    draftRepository.listPendingDraftEvents
      .mockResolvedValueOnce([first])
      .mockResolvedValueOnce([repaired])
      .mockResolvedValue([]);

    await new DraftRealtimePublisher().publishCommandResult({ draftId: 'draft-1' } as any);

    expect(
      draftRepository.markDraftEventsPublished.mock.calls.map(([, input]) => input.eventIds)
    ).toEqual([['event-1'], ['event-2']]);
  });

  it('stops after a bounded number of rounds so one flush cannot spin forever', async () => {
    let sequence = 0;
    const created: ReturnType<typeof outboxEvent>[] = [];
    draftRepository.listPendingDraftEvents.mockImplementation(async () => {
      sequence += 1;
      const event = outboxEvent(`event-${sequence}`);
      created.push(event);
      return [event];
    });
    claimReturnsRequested(created);

    await new DraftRealtimePublisher().flushPendingDraftEvents('draft-1');

    expect(draftRepository.claimDraftEvents).toHaveBeenCalledTimes(5);
    expect(draftRepository.markDraftEventsPublished).toHaveBeenCalledTimes(5);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('rounds'),
      expect.objectContaining({ draftId: 'draft-1', rounds: 5 })
    );
  });

  it('keeps a published command successful when a follow-up round fails', async () => {
    const first = outboxEvent('event-1');
    const second = outboxEvent('event-2');
    claimReturnsRequested([first, second]);
    draftRepository.listPendingDraftEvents
      .mockResolvedValueOnce([first])
      .mockResolvedValueOnce([second])
      .mockResolvedValue([]);
    draftRealtimeDispatcher.publishDraftEvent
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('redis down'));

    await expect(
      new DraftRealtimePublisher().publishCommandResult({ draftId: 'draft-1' } as any)
    ).resolves.toBeNull();

    expect(draftRepository.markDraftEventsPublished).toHaveBeenCalledTimes(1);
    expect(draftRepository.markDraftEventsFailed).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-2'],
        lockerId: expect.any(String),
        errorMessage: 'redis down',
      }
    );
  });

  it('re-checks each draft a batch flush published', async () => {
    const first = outboxEvent('event-1');
    const second = outboxEvent('event-2');
    draftRepository.listPendingDraftEventsBatch.mockResolvedValue([first]);
    claimReturnsRequested([first, second]);
    draftRepository.listPendingDraftEvents.mockResolvedValueOnce([second]).mockResolvedValue([]);

    await expect(new DraftRealtimePublisher().flushPendingDraftEventsBatch(50)).resolves.toBe(2);

    expect(draftRepository.listPendingDraftEvents).toHaveBeenCalledWith({}, 'draft-1');
    expect(
      draftRepository.markDraftEventsPublished.mock.calls.map(([, input]) => input.eventIds)
    ).toEqual([['event-1'], ['event-2']]);
  });
});

describe('outbox claims are fenced per flush', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRepositoryDefaults();
  });

  it('gives every flush its own locker id, even in one process', async () => {
    const first = outboxEvent('event-1');
    const second = outboxEvent('event-2');
    claimReturnsRequested([first, second]);
    draftRepository.listPendingDraftEvents
      .mockResolvedValueOnce([first])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([second])
      .mockResolvedValue([]);
    const publisher = new DraftRealtimePublisher();

    await publisher.flushPendingDraftEvents('draft-1');
    await publisher.flushPendingDraftEvents('draft-1');

    const claimLockers = draftRepository.claimDraftEvents.mock.calls.map(
      ([, input]) => input.lockerId
    );
    expect(claimLockers).toHaveLength(2);
    expect(claimLockers[0]).not.toBe(claimLockers[1]);
    expect(claimLockers[0].split(':')[0]).toBe(claimLockers[1].split(':')[0]);
    expect(
      draftRepository.listClaimedDraftEvents.mock.calls.map(([, input]) => input.lockerId)
    ).toEqual(claimLockers);
    expect(
      draftRepository.markDraftEventsPublished.mock.calls.map(([, input]) => input.lockerId)
    ).toEqual(claimLockers);
  });

  it('warns when another flush took over rows before this one marked them', async () => {
    const first = outboxEvent('event-1');
    claimReturnsRequested([first]);
    draftRepository.listPendingDraftEvents.mockResolvedValueOnce([first]).mockResolvedValue([]);
    draftRepository.markDraftEventsPublished.mockResolvedValueOnce(0);

    await new DraftRealtimePublisher().flushPendingDraftEvents('draft-1');

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('another flush'),
      expect.objectContaining({ claimed: 1, updated: 0, outcome: 'published' })
    );
  });

  it('fences a failure mark the same way', async () => {
    const first = outboxEvent('event-1');
    claimReturnsRequested([first]);
    draftRepository.listPendingDraftEvents.mockResolvedValueOnce([first]).mockResolvedValue([]);
    draftRealtimeDispatcher.publishDraftEvent.mockRejectedValueOnce(new Error('redis down'));
    draftRepository.markDraftEventsFailed.mockResolvedValueOnce(0);

    await expect(new DraftRealtimePublisher().flushPendingDraftEvents('draft-1')).rejects.toThrow(
      'redis down'
    );

    const [, claim] = draftRepository.claimDraftEvents.mock.calls[0];
    expect(draftRepository.markDraftEventsFailed).toHaveBeenCalledWith(
      {},
      {
        eventIds: ['event-1'],
        lockerId: claim.lockerId,
        errorMessage: 'redis down',
      }
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('another flush'),
      expect.objectContaining({ claimed: 1, updated: 0, outcome: 'failed' })
    );
  });
});
