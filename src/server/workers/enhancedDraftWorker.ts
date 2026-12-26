import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { Worker } from 'bullmq';

import { DRAFT_JOB_OPTIONS, SCHEDULED_DRAFT_EARLY_START_TOLERANCE_MS } from '@/lib/constants/draft';
import { logger } from '@/lib/logger';
import {
  findDraftsNeedingWorker,
  holdDraftWorkerLease,
  releaseDraftWorkerLease,
} from '@/server/draft/draftWorkerSwitch';
import { draftRepository } from '@/server/draft/repository/DraftRepository';
import { draftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { draftExpiryReconciler } from '@/server/draft/services/DraftExpiryReconciler';
import { draftRealtimePublisher } from '@/server/draft/services/DraftRealtimePublisher';
import {
  classifyScheduledStart,
  draftStartReconciler,
} from '@/server/draft/services/DraftStartReconciler';

import {
  draftQueue,
  getDraftStartJobId,
  type DraftJobData,
  type DraftPickExpiryJobData,
  type DraftStartJobData,
} from '../queue/draftQueue';
import { initProcessSentry, reportJobFailure } from '../monitoring/processSentry';
import {
  createTransientRedisErrorLogger,
  getRedisConnection,
  ScalableRedisConnection,
} from '../realtime/scalableConnection';

import type { Job } from 'bullmq';

interface WorkerMetrics {
  jobsProcessed: number;
  jobsFailed: number;
  averageProcessingTime: number;
  startedAt: Date;
  lastActivity: Date;
  ready: boolean;
  runtimeError?: string;
  lastErrorAt?: Date;
  workerId: string;
}

const RECONCILIATION_LOCK_KEY = 'draft:worker:reconcile-pick-expiry';
const DEFAULT_RECONCILIATION_LOCK_TTL_MS = 5 * 60 * 1000;
const DEFAULT_RECONCILIATION_INTERVAL_MS = 30 * 1000;
const MIN_RECONCILIATION_INTERVAL_MS = 5 * 1000;
const MAX_RECONCILIATION_INTERVAL_MS = 5 * 60 * 1000;
// Long enough to sit through a pause, so a resumed draft does not wait for a new worker to start.
export const DRAFT_WORKER_IDLE_EXIT_MS = 10 * 60 * 1000;
const SHUTDOWN_LIMIT_MS = 30 * 1000;
const RELEASE_RECONCILIATION_LOCK_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  end
  return 0
`;

// A `conflict:` from auto-pick means the job lost a race, except "not expired": the job fired on
// this host's clock but the database clock decides, so a worker clock running ahead fails the job
// and BullMQ retries it. The bad request is a backstop for a draft that stopped being live after
// the worker read it.
const LOST_PICK_EXPIRY_RACE_BAD_REQUESTS = new Set(['bad_request:Draft is not active']);
const PICK_CLOCK_NOT_EXPIRED = 'conflict:Pick clock has not expired';

function isLostPickExpiryRace(message: string): boolean {
  if (message === PICK_CLOCK_NOT_EXPIRED) return false;
  return message.startsWith('conflict:') || LOST_PICK_EXPIRY_RACE_BAD_REQUESTS.has(message);
}

function getReconciliationLockTtlMs(): number {
  const configuredTtl = Number(process.env.DRAFT_RECONCILIATION_LOCK_TTL_MS);
  return Number.isFinite(configuredTtl) && configuredTtl > 0
    ? Math.floor(configuredTtl)
    : DEFAULT_RECONCILIATION_LOCK_TTL_MS;
}

function getReconciliationIntervalMs(): number {
  const configuredInterval = Number(process.env.DRAFT_RECONCILIATION_INTERVAL_MS);
  if (!Number.isFinite(configuredInterval) || configuredInterval <= 0) {
    return DEFAULT_RECONCILIATION_INTERVAL_MS;
  }

  return Math.max(
    MIN_RECONCILIATION_INTERVAL_MS,
    Math.min(MAX_RECONCILIATION_INTERVAL_MS, Math.floor(configuredInterval))
  );
}

async function reconcileLiveDraftPickExpiryJobsAsLockOwner(): Promise<number> {
  const result = await draftExpiryReconciler.reconcileAllLiveDrafts();
  return result.scheduledCount + result.repairedCount;
}

/**
 * Starts SCHEDULED drafts whose start job was lost, and makes sure a start job exists for a draft
 * due before the next tick. It runs on every worker without the timer lease (a double start is
 * refused by `startDraft`) and never throws, so the timer pass after it always runs.
 */
export async function reconcileScheduledDraftStarts(): Promise<void> {
  try {
    await draftStartReconciler.reconcileDueDrafts({ horizonMs: getReconciliationIntervalMs() });
  } catch (error) {
    logger.error('Scheduled draft start reconciliation failed', error);
  }
}

export async function reconcileLiveDraftPickExpiryJobs(): Promise<number> {
  const redis = getRedisConnection();
  const lockToken = randomUUID();
  const lockTtlMs = getReconciliationLockTtlMs();
  const acquired = await redis.set(RECONCILIATION_LOCK_KEY, lockToken, 'PX', lockTtlMs, 'NX');

  if (acquired !== 'OK') {
    logger.info('Skipped live draft timer reconciliation because another worker owns the lease', {
      lockKey: RECONCILIATION_LOCK_KEY,
    });
    return 0;
  }

  try {
    return await reconcileLiveDraftPickExpiryJobsAsLockOwner();
  } finally {
    try {
      const released = await redis.eval(
        RELEASE_RECONCILIATION_LOCK_SCRIPT,
        1,
        RECONCILIATION_LOCK_KEY,
        lockToken
      );

      if (released !== 1 && released !== '1') {
        logger.warn('Draft timer reconciliation lease was no longer owned at release', {
          lockKey: RECONCILIATION_LOCK_KEY,
        });
      }
    } catch (error) {
      logger.warn('Failed to release draft timer reconciliation lease', {
        lockKey: RECONCILIATION_LOCK_KEY,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

class EnhancedDraftWorker {
  private worker: Worker<DraftJobData>;
  private metrics: WorkerMetrics;
  private cleanupInterval?: ReturnType<typeof setInterval>;
  private reconciliationInterval?: ReturnType<typeof setInterval>;
  private readonly runtimeErrorLogger = createTransientRedisErrorLogger();
  private started = false;
  private idleSince: number | null = null;

  /** `onIdle` is called once no draft has needed the worker for DRAFT_WORKER_IDLE_EXIT_MS. */
  constructor(
    workerId: string,
    private readonly onIdle?: () => void
  ) {
    this.metrics = {
      jobsProcessed: 0,
      jobsFailed: 0,
      averageProcessingTime: 0,
      startedAt: new Date(),
      lastActivity: new Date(),
      ready: false,
      workerId,
    };

    this.worker = new Worker<DraftJobData>('draftQueue', this.processJob.bind(this), {
      connection: ScalableRedisConnection.getInstance().getWorkerClient(),
      concurrency: Number(process.env.DRAFT_WORKER_CONCURRENCY) || 5,
      maxStalledCount: 3,
      stalledInterval: 30000,
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 50 },
    });

    this.setupEventHandlers();
  }

  public async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    await this.worker.waitUntilReady();
    this.metrics.ready = true;
    this.metrics.runtimeError = undefined;
    this.metrics.lastErrorAt = undefined;
    await this.checkStillNeeded();
    await reconcileScheduledDraftStarts();
    await reconcileLiveDraftPickExpiryJobs();
    this.startReconciliationJob();
    this.startCleanupJob();
    logger.info('Enhanced Draft Worker started', {
      workerId: this.metrics.workerId,
      concurrency: Number(process.env.DRAFT_WORKER_CONCURRENCY) || 5,
    });
  }

  public getMetrics(): WorkerMetrics {
    return { ...this.metrics };
  }

  private inferJobKind(job: Job<DraftJobData>): DraftJobData['kind'] | undefined {
    return (
      job.data.kind ??
      (job.name === 'start'
        ? 'draft:start-lobby'
        : job.name === 'start-draft'
          ? 'draft:start'
          : job.name === 'draft:pick-expiry'
            ? 'draft:pick-expiry'
            : undefined)
    );
  }

  private getStartJobData(
    job: Job<DraftJobData>,
    inferredKind: 'draft:start-lobby' | 'draft:start'
  ): DraftStartJobData | null {
    const data = job.data as Partial<DraftStartJobData>;
    if (typeof data.leagueId !== 'string' || typeof data.pickClock !== 'number') {
      throw new Error(`Invalid ${inferredKind} job payload`);
    }

    // Jobs enqueued before start jobs were keyed by draft carry only a league id. Resolving "the
    // league's draft" is the ambiguity draft-keyed jobs remove: it could act on a newer draft at an
    // older draft's time. Refuse them; rescheduling the draft enqueues a draft-keyed job.
    if (typeof data.draftId !== 'string' || data.draftId.length === 0) {
      logger.warn('Refusing draft start job without a draft id', {
        jobId: job.id,
        kind: inferredKind,
        leagueId: data.leagueId,
      });
      return null;
    }

    return {
      kind: inferredKind,
      draftId: data.draftId,
      leagueId: data.leagueId,
      pickClock: data.pickClock,
    };
  }

  /**
   * Re-reads the job draft's start time. Returns null (after logging why) when the job must not
   * act: the draft is gone, belongs to another league, has left SCHEDULED, has no start time, or
   * is more than the late window past it. `earlyToleranceMs` also refuses a job that fires more
   * than that before the start time, because the start time moved later.
   */
  private async readStartableSchedule(
    job: Job<DraftJobData>,
    startJob: DraftStartJobData,
    earlyToleranceMs: number
  ): Promise<{ startAt: Date } | null> {
    const { draftId, leagueId, kind } = startJob;
    const draft = await draftRepository.transaction((tx) =>
      draftRepository.findDraftScheduleById(tx, draftId)
    );
    const context = { draftId, leagueId, kind, jobId: job.id };

    if (!draft || draft.leagueId !== leagueId) {
      logger.warn('Skipping scheduled draft start for missing draft', context);
      return null;
    }

    if (draft.status !== 'SCHEDULED') {
      logger.info('Skipping scheduled draft start for non-scheduled draft', {
        ...context,
        status: draft.status,
      });
      return null;
    }

    const startAt = draft.league?.settings?.startAt ?? null;
    const timing = classifyScheduledStart(startAt, new Date(), earlyToleranceMs);
    if (timing === 'unscheduled' || !startAt) {
      logger.info('Skipping scheduled draft start without a start time', context);
      return null;
    }
    if (timing === 'early') {
      // The start time moved later; the rescheduled job or the worker start pass starts it.
      logger.info('Skipping scheduled draft start before its start time', {
        ...context,
        startAt: startAt.toISOString(),
      });
      return null;
    }
    if (timing === 'too-late') {
      // Owner decision 2026-12-12: past the late window the commissioner starts it.
      logger.info('Skipping scheduled draft start past the late-start window', {
        ...context,
        startAt: startAt.toISOString(),
      });
      return null;
    }
    return { startAt };
  }

  private getPickExpiryJobData(job: Job<DraftJobData>): DraftPickExpiryJobData {
    if ('draftId' in job.data && 'leagueId' in job.data && 'schedulingVersion' in job.data) {
      return job.data as DraftPickExpiryJobData;
    }

    throw new Error('Invalid draft:pick-expiry job payload');
  }

  private async processJob(job: Job<DraftJobData>): Promise<void> {
    const start = Date.now();
    try {
      logger.info('Processing draft job', { jobId: job.id, jobName: job.name });
      const inferredKind = this.inferJobKind(job);

      switch (inferredKind) {
        case 'draft:pick-expiry': {
          const { draftId, schedulingVersion } = this.getPickExpiryJobData(job);
          const schedule = await draftRepository.read((client) =>
            draftRepository.getLiveDraftPickExpirySchedule(client, draftId)
          );

          if (!schedule) {
            logger.info('Skipping pick expiry for missing or non-live draft', { draftId });
            break;
          }

          if (schedule.schedulingVersion !== schedulingVersion) {
            logger.info('Skipping stale pick expiry job', {
              draftId,
              expectedSchedulingVersion: schedule.schedulingVersion,
              jobSchedulingVersion: schedulingVersion,
            });
            break;
          }

          if (schedule.pickDeadlineAt && schedule.pickDeadlineAt.getTime() > Date.now()) {
            logger.info('Skipping early pick expiry job', {
              draftId,
              pickDeadlineAt: schedule.pickDeadlineAt.toISOString(),
            });
            break;
          }

          try {
            const result = await draftApplicationService.autoPick({
              draftId,
              expectedSchedulingVersion: schedulingVersion,
              requireExpired: true,
            });
            await draftRealtimePublisher.publishCommandResult(result);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (isLostPickExpiryRace(message)) {
              // A pause, a manual pick or the commissioner got there first. Retrying cannot help.
              logger.info('Skipping pick expiry after a concurrent draft change', {
                draftId,
                schedulingVersion,
                reason: message,
              });
              break;
            }
            throw error;
          }
          break;
        }
        case 'draft:start-lobby': {
          const startJob = this.getStartJobData(job, inferredKind);
          if (!startJob) break;
          // The lobby opens ahead of the start, so only a cleared or long-past time stops it here.
          const schedule = await this.readStartableSchedule(job, startJob, Infinity);
          if (!schedule) break;
          const { draftId, leagueId, pickClock } = startJob;
          const result = await draftApplicationService.openScheduledLobby({ draftId, leagueId });

          // Queue the start before publishing: a failed publish must not lose the start.
          if (result.data.scheduledStartAt) {
            const runAt = new Date(result.data.scheduledStartAt);
            const delay = Math.max(0, runAt.getTime() - Date.now());
            const jobId = getDraftStartJobId(draftId);

            await draftQueue.remove(jobId).catch(() => 0);
            await draftQueue.add(
              'start-draft',
              {
                kind: 'draft:start',
                draftId,
                leagueId,
                pickClock,
              },
              {
                ...DRAFT_JOB_OPTIONS,
                delay,
                jobId,
              }
            );
          }

          // The opening is committed with its outbox event, so a failed flush is redelivered by
          // the socket server's outbox sweep; retrying the job cannot open the lobby again.
          try {
            await draftRealtimePublisher.publishCommandResult(result);
          } catch (error) {
            logger.warn('Failed to publish opened draft lobby', {
              draftId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
          break;
        }
        case 'draft:start': {
          const startJob = this.getStartJobData(job, inferredKind);
          if (!startJob) break;
          const schedule = await this.readStartableSchedule(
            job,
            startJob,
            SCHEDULED_DRAFT_EARLY_START_TOLERANCE_MS
          );
          if (!schedule) break;
          const { draftId } = startJob;

          const result = await draftApplicationService.startDraft({ draftId });
          try {
            await draftRealtimePublisher.publishCommandResult(result);
          } catch (error) {
            // The start is committed with its outbox event; retrying the job cannot start it again.
            logger.warn('Failed to publish scheduled draft start', {
              draftId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
          break;
        }
        default:
          logger.warn('Unhandled draft job kind', {
            jobId: job.id,
            jobName: job.name,
            inferredKind,
            data: job.data,
          });
      }
    } catch (error) {
      this.updateMetrics(Date.now() - start, true);
      // A warning here: the `failed` handler reports each failure to Sentry once, with its tags.
      logger.warn('Draft job failed', {
        jobId: job.id,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    this.updateMetrics(Date.now() - start, false);
  }

  private setupEventHandlers(): void {
    this.worker.on('ready', () => {
      this.runtimeErrorLogger.reset();
      this.metrics.ready = true;
      this.metrics.runtimeError = undefined;
      this.metrics.lastErrorAt = undefined;
      logger.info('Worker connection ready', { workerId: this.metrics.workerId });
    });

    this.worker.on('error', (err: Error) => {
      this.metrics.ready = false;
      this.metrics.runtimeError = err.message;
      this.metrics.lastErrorAt = new Date();
      this.runtimeErrorLogger.logError('Worker runtime error', err, {
        workerId: this.metrics.workerId,
      });
    });

    this.worker.on('completed', (job: Job<DraftJobData>) => {
      logger.debug('Job completed', { jobId: job.id, workerId: this.metrics.workerId });
    });

    this.worker.on('failed', (job: Job<DraftJobData> | undefined, err: Error) => {
      logger.warn('Draft job failed in worker', { jobId: job?.id, error: err.message });
      reportJobFailure('draftQueue', job, err);
    });

    this.worker.on('stalled', (jobId: string) => {
      logger.warn('Job stalled', { jobId, workerId: this.metrics.workerId });
    });
  }

  private updateMetrics(processingTime: number, failed: boolean): void {
    this.metrics.lastActivity = new Date();
    if (failed) {
      this.metrics.jobsFailed++;
    } else {
      this.metrics.jobsProcessed++;
      const n = this.metrics.jobsProcessed;
      this.metrics.averageProcessingTime =
        n === 1
          ? processingTime
          : (this.metrics.averageProcessingTime * (n - 1) + processingTime) / n;
    }
  }

  private startCleanupJob(): void {
    this.cleanupInterval = setInterval(
      () => {
        void (async () => {
          try {
            await draftQueue.clean(24 * 60 * 60 * 1000, 100);
            logger.info('Queue cleanup completed', { workerId: this.metrics.workerId });
          } catch (error) {
            logger.error('Queue cleanup failed', error, {
              workerId: this.metrics.workerId,
            });
          }
        })();
      },
      60 * 60 * 1000
    );
  }

  private startReconciliationJob(): void {
    this.reconciliationInterval = setInterval(() => {
      // The start pass runs first and outside the timer lease, so a draft started this tick gets
      // its first pick timer from the same tick's timer pass if its own repair missed.
      void (async () => {
        await reconcileScheduledDraftStarts();
        await reconcileLiveDraftPickExpiryJobs();
      })().catch((error) => {
        logger.error('Draft timer reconciliation failed', error, {
          workerId: this.metrics.workerId,
        });
      });
      void this.checkStillNeeded();
    }, getReconciliationIntervalMs());
  }

  /**
   * Tells the web app a worker is running, so it does not start another, and calls `onIdle` when no
   * draft needs one any more. A failed check counts as needed: stopping a worker mid-draft is worse
   * than paying for a few more minutes.
   */
  private async checkStillNeeded(): Promise<void> {
    try {
      await holdDraftWorkerLease(this.metrics.workerId);
      if (!this.onIdle) return;
      if ((await findDraftsNeedingWorker()).length > 0) {
        this.idleSince = null;
        return;
      }
      this.idleSince ??= Date.now();
      if (Date.now() - this.idleSince < DRAFT_WORKER_IDLE_EXIT_MS) return;

      // Let go before the last look: a draft that goes live after it finds no lease and starts a
      // new worker, and one that went live before it is seen here.
      await releaseDraftWorkerLease(this.metrics.workerId);
      if ((await findDraftsNeedingWorker()).length > 0) {
        this.idleSince = null;
        await holdDraftWorkerLease(this.metrics.workerId);
        return;
      }
      if (!this.started) return;
      this.stopTimers();
      this.onIdle();
    } catch (error) {
      this.idleSince = null;
      logger.warn('Failed to check whether a draft still needs the worker', {
        workerId: this.metrics.workerId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private stopTimers(): void {
    if (this.reconciliationInterval) {
      clearInterval(this.reconciliationInterval);
      this.reconciliationInterval = undefined;
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = undefined;
    }
  }

  public async shutdown(): Promise<void> {
    this.stopTimers();
    // Released first, so the next check can replace a worker that Google stopped mid-draft.
    const shutdownResults = await Promise.allSettled([
      releaseDraftWorkerLease(this.metrics.workerId),
      this.worker.close(),
    ]);
    for (const result of shutdownResults) {
      if (result.status === 'rejected') {
        logger.warn('Error during worker shutdown', {
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        });
      }
    }
    this.started = false;
    this.metrics.ready = false;
    logger.info('Enhanced Draft Worker shutdown complete', { workerId: this.metrics.workerId });
  }
}

function isDirectWorkerEntrypoint(): boolean {
  const entrypoint = process.argv[1];
  return Boolean(entrypoint && pathToFileURL(entrypoint).href === import.meta.url);
}

async function shutdownDirectWorker(
  reason: NodeJS.Signals | 'idle',
  worker: EnhancedDraftWorker
): Promise<void> {
  logger.info('Enhanced Draft Worker is shutting down', { reason });
  // A stuck Redis connection or job must not keep a container that costs money alive.
  setTimeout(() => process.exit(0), SHUTDOWN_LIMIT_MS).unref();
  try {
    await worker.shutdown();
  } finally {
    await ScalableRedisConnection.shutdownInstance();
  }
  process.exit(0);
}

if (isDirectWorkerEntrypoint()) {
  initProcessSentry('draft-worker');
  // Set on the Cloud Run job (compute.tf). A worker you start yourself runs until you stop it.
  const onIdle =
    process.env.DRAFT_WORKER_EXIT_WHEN_IDLE === 'true'
      ? () => void shutdownDirectWorker('idle', directWorker)
      : undefined;
  const directWorker = new EnhancedDraftWorker(`draft-worker-${process.pid}-${Date.now()}`, onIdle);

  directWorker.start().catch((error) => {
    logger.error('Failed to start Enhanced Draft Worker process', error);
    process.exit(1);
  });

  process.once('SIGINT', () => {
    void shutdownDirectWorker('SIGINT', directWorker);
  });
  process.once('SIGTERM', () => {
    void shutdownDirectWorker('SIGTERM', directWorker);
  });
}

export { EnhancedDraftWorker };
