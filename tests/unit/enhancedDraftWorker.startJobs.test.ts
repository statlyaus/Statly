import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  processors,
  draftQueue,
  draftRepository,
  draftApplicationService,
  draftRealtimePublisher,
  logger,
} = vi.hoisted(() => ({
  processors: [] as Array<(job: unknown) => Promise<void>>,
  draftQueue: {
    remove: vi.fn(),
    add: vi.fn(),
  },
  draftRepository: {
    transaction: vi.fn(),
    findDraftScheduleById: vi.fn(),
  },
  draftApplicationService: {
    openScheduledLobby: vi.fn(),
    startDraft: vi.fn(),
  },
  draftRealtimePublisher: {
    publishDraftState: vi.fn(),
    publishCommandResult: vi.fn(),
  },
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('bullmq', () => ({
  Worker: class {
    on = vi.fn();

    constructor(_name: string, processor: (job: unknown) => Promise<void>) {
      processors.push(processor);
    }
  },
  QueueEvents: class {
    on = vi.fn();
  },
}));

vi.mock('@/lib/logger', () => ({ logger }));

vi.mock('@/server/realtime/scalableConnection', () => ({
  createTransientRedisErrorLogger: () => ({ logError: vi.fn(), reset: vi.fn() }),
  getRedisConnection: vi.fn(),
  ScalableRedisConnection: {
    getInstance: () => ({
      getWorkerClient: vi.fn(),
      getQueueEventsClient: vi.fn(),
    }),
  },
}));

vi.mock('@/server/queue/draftQueue', () => ({
  draftQueue,
  getDraftStartJobId: (draftId: string) => `start-job:${draftId}`,
}));

vi.mock('@/server/draft/repository/DraftRepository', () => ({ draftRepository }));
vi.mock('@/server/draft/services/DraftApplicationService', () => ({ draftApplicationService }));
vi.mock('@/server/draft/services/DraftRealtimePublisher', () => ({ draftRealtimePublisher }));
vi.mock('@/server/draft/services/DraftExpiryReconciler', () => ({
  draftExpiryReconciler: { reconcileAllLiveDrafts: vi.fn() },
}));
vi.mock('@/server/draft/services/DraftStartReconciler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/draft/services/DraftStartReconciler')>()),
  draftStartReconciler: { reconcileDueDrafts: vi.fn() },
}));

import { EnhancedDraftWorker } from '@/server/workers/enhancedDraftWorker';

// The draft row as findDraftScheduleById returns it, with the league's start time.
function scheduledDraft(startAt: Date | null, overrides: Record<string, unknown> = {}) {
  return {
    id: 'draft-2026',
    leagueId: 'league-1',
    status: 'SCHEDULED',
    league: { settings: { startAt } },
    ...overrides,
  };
}

const START_JOB = {
  id: 'start-1',
  name: 'start-draft',
  data: { kind: 'draft:start', draftId: 'draft-2026', leagueId: 'league-1', pickClock: 90_000 },
};

const LOBBY_JOB = {
  id: 'lobby-1',
  name: 'start',
  data: {
    kind: 'draft:start-lobby',
    draftId: 'draft-2026',
    leagueId: 'league-1',
    pickClock: 90_000,
  },
};

function processJob(job: { id: string; name: string; data: Record<string, unknown> }) {
  new EnhancedDraftWorker('worker-test');
  const processor = processors.at(-1);
  if (!processor) throw new Error('Worker processor was not registered');
  return processor(job);
}

describe('EnhancedDraftWorker draft start jobs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    draftRepository.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
    draftQueue.remove.mockResolvedValue(1);
    draftQueue.add.mockResolvedValue({ id: 'job' });
    draftRealtimePublisher.publishDraftState.mockResolvedValue(undefined);
    draftRealtimePublisher.publishCommandResult.mockResolvedValue(undefined);
  });

  it('opens the lobby of the job draft and schedules its start under that draft', async () => {
    const scheduledStartAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    draftRepository.findDraftScheduleById.mockResolvedValue(
      scheduledDraft(new Date(scheduledStartAt))
    );
    draftApplicationService.openScheduledLobby.mockResolvedValue({
      draftId: 'draft-2026',
      data: { scheduledStartAt },
    });

    await processJob({
      id: 'lobby-1',
      name: 'start',
      data: {
        kind: 'draft:start-lobby',
        draftId: 'draft-2026',
        leagueId: 'league-1',
        pickClock: 90_000,
      },
    });

    expect(draftApplicationService.openScheduledLobby).toHaveBeenCalledWith({
      draftId: 'draft-2026',
      leagueId: 'league-1',
    });
    expect(draftQueue.remove).toHaveBeenCalledWith('start-job:draft-2026');
    expect(draftQueue.add).toHaveBeenCalledWith(
      'start-draft',
      { kind: 'draft:start', draftId: 'draft-2026', leagueId: 'league-1', pickClock: 90_000 },
      expect.objectContaining({ jobId: 'start-job:draft-2026' })
    );
  });

  it('starts the draft named by the job', async () => {
    draftRepository.findDraftScheduleById.mockResolvedValue(scheduledDraft(new Date()));
    draftApplicationService.startDraft.mockResolvedValue({ draftId: 'draft-2026' });

    await processJob(START_JOB);

    expect(draftRepository.findDraftScheduleById).toHaveBeenCalledWith({}, 'draft-2026');
    expect(draftApplicationService.startDraft).toHaveBeenCalledWith({ draftId: 'draft-2026' });
  });

  it('starts a draft a few minutes late, inside the 15-minute window', async () => {
    draftRepository.findDraftScheduleById.mockResolvedValue(
      scheduledDraft(new Date(Date.now() - 10 * 60 * 1000))
    );
    draftApplicationService.startDraft.mockResolvedValue({ draftId: 'draft-2026' });

    await processJob(START_JOB);

    expect(draftApplicationService.startDraft).toHaveBeenCalledWith({ draftId: 'draft-2026' });
  });

  it('skips the start when the start time moved later', async () => {
    draftRepository.findDraftScheduleById.mockResolvedValue(
      scheduledDraft(new Date(Date.now() + 60 * 60 * 1000))
    );

    await processJob(START_JOB);

    expect(draftApplicationService.startDraft).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      'Skipping scheduled draft start before its start time',
      expect.objectContaining({ draftId: 'draft-2026' })
    );
  });

  it('skips the start when the start time was cleared', async () => {
    draftRepository.findDraftScheduleById.mockResolvedValue(scheduledDraft(null));

    await processJob(START_JOB);

    expect(draftApplicationService.startDraft).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      'Skipping scheduled draft start without a start time',
      expect.objectContaining({ draftId: 'draft-2026' })
    );
  });

  it('skips the start more than 15 minutes after the start time', async () => {
    draftRepository.findDraftScheduleById.mockResolvedValue(
      scheduledDraft(new Date(Date.now() - 16 * 60 * 1000))
    );

    await processJob(START_JOB);

    expect(draftApplicationService.startDraft).not.toHaveBeenCalled();
  });

  it('adds the start job before flushing the lobby outbox event, and keeps it when the flush fails', async () => {
    const scheduledStartAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    draftRepository.findDraftScheduleById.mockResolvedValue(
      scheduledDraft(new Date(scheduledStartAt))
    );
    const lobbyResult = {
      draftId: 'draft-2026',
      outboxEventIds: ['event-lobby'],
      data: { scheduledStartAt },
    };
    draftApplicationService.openScheduledLobby.mockResolvedValue(lobbyResult);
    draftRealtimePublisher.publishCommandResult.mockRejectedValue(new Error('redis down'));

    await expect(processJob(LOBBY_JOB)).resolves.toBeUndefined();

    expect(draftQueue.add).toHaveBeenCalledWith(
      'start-draft',
      expect.objectContaining({ kind: 'draft:start', draftId: 'draft-2026' }),
      expect.objectContaining({ jobId: 'start-job:draft-2026' })
    );
    expect(draftQueue.add.mock.invocationCallOrder[0]).toBeLessThan(
      draftRealtimePublisher.publishCommandResult.mock.invocationCallOrder[0]
    );
    expect(logger.warn).toHaveBeenCalledWith(
      'Failed to publish opened draft lobby',
      expect.objectContaining({ draftId: 'draft-2026' })
    );
  });

  it('flushes the opened lobby through the draft outbox, which the sweep redelivers on failure', async () => {
    const scheduledStartAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    draftRepository.findDraftScheduleById.mockResolvedValue(
      scheduledDraft(new Date(scheduledStartAt))
    );
    const lobbyResult = {
      draftId: 'draft-2026',
      outboxEventIds: ['event-lobby'],
      data: { scheduledStartAt },
    };
    draftApplicationService.openScheduledLobby.mockResolvedValue(lobbyResult);

    await processJob(LOBBY_JOB);

    expect(draftRealtimePublisher.publishCommandResult).toHaveBeenCalledWith(lobbyResult);
    expect(draftRealtimePublisher.publishDraftState).not.toHaveBeenCalled();
  });

  it.each([
    ['cleared', null],
    ['more than 15 minutes past', new Date(Date.now() - 16 * 60 * 1000)],
  ])('does not open the lobby when the start time is %s', async (_label, startAt) => {
    draftRepository.findDraftScheduleById.mockResolvedValue(scheduledDraft(startAt));

    await processJob(LOBBY_JOB);

    expect(draftApplicationService.openScheduledLobby).not.toHaveBeenCalled();
    expect(draftQueue.add).not.toHaveBeenCalled();
  });

  it('refuses a start job whose draft belongs to another league', async () => {
    draftRepository.findDraftScheduleById.mockResolvedValue(
      scheduledDraft(new Date(), { leagueId: 'league-other' })
    );

    await processJob({
      id: 'start-1',
      name: 'start-draft',
      data: { kind: 'draft:start', draftId: 'draft-2026', leagueId: 'league-1', pickClock: 90_000 },
    });

    expect(draftApplicationService.startDraft).not.toHaveBeenCalled();
  });

  it.each([
    ['draft:start-lobby', 'start'],
    ['draft:start', 'start-draft'],
  ])('refuses a legacy %s job without a draft id', async (kind, name) => {
    await processJob({
      id: 'legacy-1',
      name,
      data: { kind, leagueId: 'league-1', pickClock: 90_000 },
    });

    expect(draftApplicationService.openScheduledLobby).not.toHaveBeenCalled();
    expect(draftApplicationService.startDraft).not.toHaveBeenCalled();
    expect(draftRepository.transaction).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith('Refusing draft start job without a draft id', {
      jobId: 'legacy-1',
      kind,
      leagueId: 'league-1',
    });
  });
});
