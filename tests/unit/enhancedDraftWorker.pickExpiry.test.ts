import { beforeEach, describe, expect, it, vi } from 'vitest';

const { processors, draftRepository, draftApplicationService, draftRealtimePublisher, logger } =
  vi.hoisted(() => ({
    processors: [] as Array<(job: unknown) => Promise<void>>,
    draftRepository: {
      read: vi.fn(),
      getLiveDraftPickExpirySchedule: vi.fn(),
    },
    draftApplicationService: {
      autoPick: vi.fn(),
    },
    draftRealtimePublisher: {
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
  getRedisConnection: vi.fn(),
  ScalableRedisConnection: {
    getInstance: () => ({
      getWorkerClient: vi.fn(),
      getQueueEventsClient: vi.fn(),
    }),
  },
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

const EXPIRY_JOB = {
  id: 'draft-1:pick-expiry:7',
  name: 'draft:pick-expiry',
  data: {
    kind: 'draft:pick-expiry',
    draftId: 'draft-1',
    leagueId: 'league-1',
    schedulingVersion: 7,
  },
};

function liveSchedule(overrides: Record<string, unknown> = {}) {
  return {
    draftId: 'draft-1',
    leagueId: 'league-1',
    currentPick: 3,
    schedulingVersion: 7,
    pickStartedAt: new Date(Date.now() - 120_000),
    pickDeadlineAt: new Date(Date.now() - 1_000),
    pausedRemainingSeconds: null,
    clockDurationSeconds: 119,
    startedAt: new Date(Date.now() - 600_000),
    lastPickOverall: 2,
    lastPickMadeAt: new Date(Date.now() - 120_000),
    pickSeconds: 119,
    allowAutoPick: true,
    ...overrides,
  };
}

function processJob(job: typeof EXPIRY_JOB) {
  new EnhancedDraftWorker('worker-test');
  const processor = processors.at(-1);
  if (!processor) throw new Error('Worker processor was not registered');
  return processor(job);
}

describe('EnhancedDraftWorker pick expiry jobs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    draftRepository.read.mockImplementation((work: (client: unknown) => unknown) => work({}));
    draftRepository.getLiveDraftPickExpirySchedule.mockResolvedValue(liveSchedule());
    draftApplicationService.autoPick.mockResolvedValue({ draftId: 'draft-1' });
    draftRealtimePublisher.publishCommandResult.mockResolvedValue(undefined);
  });

  it('auto-picks an expired clock for the job revision', async () => {
    await processJob(EXPIRY_JOB);

    expect(draftApplicationService.autoPick).toHaveBeenCalledWith({
      draftId: 'draft-1',
      expectedSchedulingVersion: 7,
      requireExpired: true,
    });
    expect(draftRealtimePublisher.publishCommandResult).toHaveBeenCalledOnce();
  });

  it('completes without auto-picking when the league has auto-pick off', async () => {
    draftRepository.getLiveDraftPickExpirySchedule.mockResolvedValue(
      liveSchedule({ allowAutoPick: false })
    );

    await expect(processJob(EXPIRY_JOB)).resolves.toBeUndefined();

    expect(draftApplicationService.autoPick).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      'Skipping pick expiry because the league has auto-pick off',
      expect.objectContaining({ draftId: 'draft-1', schedulingVersion: 7 })
    );
  });

  it.each([
    'conflict:Draft scheduling changed',
    'conflict:Pick clock has not expired',
    'conflict:Pick slot already filled',
    'bad_request:Draft is not active',
    'bad_request:Auto-pick is not allowed',
  ])('treats a lost race (%s) as a skip, not a failure', async (message) => {
    draftApplicationService.autoPick.mockRejectedValue(new Error(message));

    await expect(processJob(EXPIRY_JOB)).resolves.toBeUndefined();

    expect(draftRealtimePublisher.publishCommandResult).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      'Skipping pick expiry after a concurrent draft change',
      expect.objectContaining({ draftId: 'draft-1', schedulingVersion: 7, reason: message })
    );
  });

  it('still fails the job on any other auto-pick error', async () => {
    draftApplicationService.autoPick.mockRejectedValue(
      new Error('bad_request:No available players to auto-pick')
    );

    await expect(processJob(EXPIRY_JOB)).rejects.toThrow(
      'bad_request:No available players to auto-pick'
    );
  });
});
