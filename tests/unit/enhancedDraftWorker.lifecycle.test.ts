import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  draftExpiryReconciler,
  draftStartReconciler,
  draftQueue,
  draftWorkerSwitch,
  redis,
  workerInstances,
} = vi.hoisted(() => ({
  draftWorkerSwitch: {
    findDraftsNeedingWorker: vi.fn(),
    holdDraftWorkerLease: vi.fn(),
    releaseDraftWorkerLease: vi.fn(),
  },
  draftExpiryReconciler: {
    reconcileAllLiveDrafts: vi.fn(),
  },
  draftStartReconciler: {
    reconcileDueDrafts: vi.fn(),
  },
  draftQueue: {
    clean: vi.fn(),
    remove: vi.fn(),
    add: vi.fn(),
  },
  redis: {
    set: vi.fn(),
    eval: vi.fn(),
  },
  workerInstances: [] as Array<Record<string, ReturnType<typeof vi.fn>>>,
}));

vi.mock('bullmq', () => ({
  Worker: class {
    waitUntilReady = vi.fn().mockResolvedValue(undefined);
    on = vi.fn();
    close = vi.fn().mockResolvedValue(undefined);

    constructor() {
      workerInstances.push(this as unknown as Record<string, ReturnType<typeof vi.fn>>);
    }
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const reportJobFailure = vi.hoisted(() => vi.fn());
vi.mock('@/server/monitoring/processSentry', () => ({
  initProcessSentry: vi.fn(),
  reportJobFailure,
}));

vi.mock('@/server/realtime/scalableConnection', () => ({
  createTransientRedisErrorLogger: () => ({ logError: vi.fn(), reset: vi.fn() }),
  getRedisConnection: () => redis,
  ScalableRedisConnection: {
    getInstance: () => ({
      getWorkerClient: vi.fn(),
      getQueueEventsClient: vi.fn(),
    }),
    shutdownInstance: vi.fn(),
  },
}));

vi.mock('@/server/queue/draftQueue', () => ({
  draftQueue,
  getDraftStartJobId: vi.fn(),
}));

vi.mock('@/server/draft/draftWorkerSwitch', () => draftWorkerSwitch);
vi.mock('@/server/draft/repository/DraftRepository', () => ({
  draftRepository: {},
}));
vi.mock('@/server/draft/services/DraftApplicationService', () => ({
  draftApplicationService: {},
}));
vi.mock('@/server/draft/services/DraftRealtimePublisher', () => ({
  draftRealtimePublisher: {},
}));
vi.mock('@/server/draft/services/DraftExpiryReconciler', () => ({
  draftExpiryReconciler,
}));
vi.mock('@/server/draft/services/DraftStartReconciler', () => ({
  draftStartReconciler,
}));

import {
  DRAFT_WORKER_IDLE_EXIT_MS,
  EnhancedDraftWorker,
} from '@/server/workers/enhancedDraftWorker';

describe('EnhancedDraftWorker reconciliation lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    process.env.DRAFT_RECONCILIATION_INTERVAL_MS = '5000';
    redis.set.mockResolvedValue('OK');
    redis.eval.mockResolvedValue(1);
    draftExpiryReconciler.reconcileAllLiveDrafts.mockResolvedValue({
      scheduledCount: 0,
      repairedCount: 0,
      skippedCount: 0,
    });
    draftStartReconciler.reconcileDueDrafts.mockResolvedValue({});
    draftWorkerSwitch.findDraftsNeedingWorker.mockReset().mockResolvedValue([]);
    draftWorkerSwitch.holdDraftWorkerLease.mockReset().mockResolvedValue(undefined);
    draftWorkerSwitch.releaseDraftWorkerLease.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete process.env.DRAFT_RECONCILIATION_INTERVAL_MS;
    vi.useRealTimers();
  });

  it('reconciles on startup and periodically, then stops reconciliation on shutdown', async () => {
    const worker = new EnhancedDraftWorker('worker-1');

    await worker.start();
    expect(draftExpiryReconciler.reconcileAllLiveDrafts).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(draftExpiryReconciler.reconcileAllLiveDrafts).toHaveBeenCalledTimes(2);

    await worker.shutdown();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(draftExpiryReconciler.reconcileAllLiveDrafts).toHaveBeenCalledTimes(2);
    expect(workerInstances.at(-1)?.close).toHaveBeenCalledOnce();
  });

  it('runs the scheduled-start pass before the timer pass, on startup and every tick, outside the lease', async () => {
    // Another worker owns the timer lease: the start pass still runs.
    redis.set.mockResolvedValue(null);
    const worker = new EnhancedDraftWorker('worker-3');

    await worker.start();
    expect(draftStartReconciler.reconcileDueDrafts).toHaveBeenCalledTimes(1);
    expect(draftStartReconciler.reconcileDueDrafts).toHaveBeenCalledWith({ horizonMs: 5_000 });

    await vi.advanceTimersByTimeAsync(5_000);
    expect(draftStartReconciler.reconcileDueDrafts).toHaveBeenCalledTimes(2);
    expect(draftExpiryReconciler.reconcileAllLiveDrafts).not.toHaveBeenCalled();

    redis.set.mockResolvedValue('OK');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(draftStartReconciler.reconcileDueDrafts.mock.invocationCallOrder[2]).toBeLessThan(
      draftExpiryReconciler.reconcileAllLiveDrafts.mock.invocationCallOrder[0]
    );

    await worker.shutdown();
  });

  it('keeps the timer pass running when the scheduled-start pass fails', async () => {
    draftStartReconciler.reconcileDueDrafts.mockRejectedValue(new Error('database unavailable'));
    const worker = new EnhancedDraftWorker('worker-4');

    await worker.start();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(draftExpiryReconciler.reconcileAllLiveDrafts).toHaveBeenCalledTimes(2);
    await worker.shutdown();
  });

  it('reports a failed draft job to Sentry with the job, so its league is tagged', async () => {
    const worker = new EnhancedDraftWorker('worker-2');
    await worker.start();

    const failedHandler = workerInstances
      .at(-1)
      ?.on.mock.calls.find(([event]) => event === 'failed')?.[1] as (
      job: unknown,
      error: Error
    ) => void;
    const job = { id: 'job-9', name: 'draft:pick-expiry', data: { leagueId: 'league-1' } };
    const error = new Error('pick expiry failed');
    failedHandler(job, error);

    expect(reportJobFailure).toHaveBeenCalledWith('draftQueue', job, error);
    await worker.shutdown();
  });

  describe('stopping when no draft needs it', () => {
    const start = async () => {
      const onIdle = vi.fn();
      const worker = new EnhancedDraftWorker('worker-idle', onIdle);
      await worker.start();
      return { onIdle, worker };
    };

    it('says it is running at startup and on every tick, and lets go on shutdown', async () => {
      const { worker } = await start();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(draftWorkerSwitch.holdDraftWorkerLease).toHaveBeenCalledTimes(3);

      await worker.shutdown();
      expect(draftWorkerSwitch.releaseDraftWorkerLease).toHaveBeenCalledOnce();
    });

    it('goes idle once, after ten minutes without a draft', async () => {
      const { onIdle, worker } = await start();

      await vi.advanceTimersByTimeAsync(DRAFT_WORKER_IDLE_EXIT_MS - 5_000);
      expect(onIdle).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(onIdle).toHaveBeenCalledOnce();

      await vi.advanceTimersByTimeAsync(60_000);
      expect(onIdle).toHaveBeenCalledOnce();
      await worker.shutdown();
    });

    it('starts the ten minutes again when a draft needs it in between', async () => {
      const { onIdle, worker } = await start();
      await vi.advanceTimersByTimeAsync(DRAFT_WORKER_IDLE_EXIT_MS - 5_000);
      draftWorkerSwitch.findDraftsNeedingWorker.mockResolvedValueOnce(['draft-1']);

      await vi.advanceTimersByTimeAsync(DRAFT_WORKER_IDLE_EXIT_MS);
      expect(onIdle).not.toHaveBeenCalled();
      await worker.shutdown();
    });

    it('stays when a draft goes live as it lets go', async () => {
      const { onIdle, worker } = await start();
      draftWorkerSwitch.releaseDraftWorkerLease.mockImplementationOnce(() => {
        draftWorkerSwitch.findDraftsNeedingWorker.mockResolvedValue(['draft-1']);
        return Promise.resolve();
      });

      await vi.advanceTimersByTimeAsync(DRAFT_WORKER_IDLE_EXIT_MS * 2);
      expect(onIdle).not.toHaveBeenCalled();
      expect(
        draftWorkerSwitch.holdDraftWorkerLease.mock.invocationCallOrder.at(-1)
      ).toBeGreaterThan(draftWorkerSwitch.releaseDraftWorkerLease.mock.invocationCallOrder[0]!);
      await worker.shutdown();
    });

    it('stays while it cannot read which drafts need it', async () => {
      draftWorkerSwitch.findDraftsNeedingWorker.mockRejectedValue(new Error('database down'));
      const { onIdle, worker } = await start();

      await vi.advanceTimersByTimeAsync(DRAFT_WORKER_IDLE_EXIT_MS * 2);
      expect(onIdle).not.toHaveBeenCalled();
      await worker.shutdown();
    });

    it('never goes idle when it was started without a handler', async () => {
      const worker = new EnhancedDraftWorker('worker-by-hand');
      await worker.start();

      await vi.advanceTimersByTimeAsync(DRAFT_WORKER_IDLE_EXIT_MS * 2);
      expect(draftWorkerSwitch.findDraftsNeedingWorker).not.toHaveBeenCalled();
      expect(draftWorkerSwitch.releaseDraftWorkerLease).not.toHaveBeenCalled();
      await worker.shutdown();
    });
  });
});
