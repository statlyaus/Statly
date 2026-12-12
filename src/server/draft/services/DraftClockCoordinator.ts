import { logger } from '@/lib/logger';
import { incCounter, METRICS } from '@/server/metrics';
import { getDraftPickExpiryVersionedJobId } from '@/server/queue/draftQueue';

import type { DraftClockScheduleReceipt, LiveDraftClockToken } from '../domain/draftTypes';
import { draftRepository, type LiveDraftPickExpirySchedule } from '../repository/DraftRepository';
import {
  draftClockConvergenceService,
  hasValidLiveDraftClockAnchors,
} from './DraftClockConvergenceService';
import { draftScheduler } from './DraftScheduler';

export type DraftClockReadyResult = {
  receipt: DraftClockScheduleReceipt | null;
  repaired: boolean;
  /** True when a tolerant caller got persisted state without a BullMQ expiry job. */
  schedulingDeferred: boolean;
};

export type EnsureDraftClockReadyOptions = {
  /**
   * Room reads set this so a Redis outage cannot block them. A scheduling failure is logged and
   * reported as deferred instead of thrown; the worker's periodic reconciler re-arms the timer.
   * Prisma convergence errors still throw.
   */
  tolerateSchedulingFailure?: boolean;
};

const MAX_COORDINATION_ATTEMPTS = 3;
const SCHEDULING_FAILURE_COOLDOWN_MS = 10_000;

// After a scheduling failure, tolerant reads in this process skip Redis until this time instead
// of each waiting out the command timeout. Any successful schedule clears it.
let schedulingCooldownUntil = 0;

function toLiveClockToken(
  schedule: LiveDraftPickExpirySchedule & {
    pickStartedAt: Date;
    pickDeadlineAt: Date;
    clockDurationSeconds: number;
  }
): LiveDraftClockToken {
  return {
    draftId: schedule.draftId,
    leagueId: schedule.leagueId,
    currentPick: schedule.currentPick,
    status: 'LIVE',
    stateRevision: schedule.schedulingVersion,
    durationSeconds: schedule.clockDurationSeconds,
    startedAt: schedule.pickStartedAt,
    deadlineAt: schedule.pickDeadlineAt,
    pausedRemainingSeconds: null,
  };
}

function scheduleMatchesToken(
  schedule: LiveDraftPickExpirySchedule,
  token: LiveDraftClockToken
): boolean {
  return Boolean(
    hasValidLiveDraftClockAnchors(schedule) &&
    schedule.draftId === token.draftId &&
    schedule.leagueId === token.leagueId &&
    schedule.currentPick === token.currentPick &&
    schedule.schedulingVersion === token.stateRevision &&
    schedule.clockDurationSeconds === token.durationSeconds &&
    schedule.pickStartedAt.getTime() === token.startedAt.getTime() &&
    schedule.pickDeadlineAt.getTime() === token.deadlineAt.getTime()
  );
}

/**
 * Sole hot-path boundary for making the current durable LIVE clock schedulable. Repairs are
 * committed through Prisma first, and BullMQ accepts an immutable revision-addressed job before a
 * receipt is returned. A league with auto-pick off gets a receipt without a job. Reconciliation
 * callers can safely retry after any process crash.
 */
export class DraftClockCoordinator {
  async ensureReady(
    draftId: string,
    options: EnsureDraftClockReadyOptions = {}
  ): Promise<DraftClockReadyResult> {
    const tolerateSchedulingFailure = options.tolerateSchedulingFailure === true;
    let repaired = false;

    for (let attempt = 1; attempt <= MAX_COORDINATION_ATTEMPTS; attempt += 1) {
      const convergence = await draftClockConvergenceService.convergeDraft(draftId);
      repaired ||= convergence.repaired;
      const schedule = convergence.schedule;

      if (!schedule) {
        return { receipt: null, repaired, schedulingDeferred: false };
      }
      if (!hasValidLiveDraftClockAnchors(schedule)) {
        throw new Error(`Cannot schedule unconverged LIVE draft clock: ${draftId}`);
      }

      const token = toLiveClockToken(schedule);
      if (!schedule.allowAutoPick) {
        // With auto-pick off an expired clock waits for the manager or the commissioner, so no
        // expiry job is needed. The converged revision is still ready to read and publish.
        return {
          receipt: { token, jobId: null, acceptedAt: new Date(), repaired },
          repaired,
          schedulingDeferred: false,
        };
      }
      if (tolerateSchedulingFailure && Date.now() < schedulingCooldownUntil) {
        incCounter(METRICS.draftClockSchedulingDeferred, 1, { reason: 'cooldown' });
        return { receipt: null, repaired, schedulingDeferred: true };
      }

      try {
        await draftScheduler.schedulePickExpiry({
          draftId: token.draftId,
          leagueId: token.leagueId,
          schedulingVersion: token.stateRevision,
          pickDeadlineAt: token.deadlineAt,
        });
      } catch (error) {
        schedulingCooldownUntil = Date.now() + SCHEDULING_FAILURE_COOLDOWN_MS;
        if (!tolerateSchedulingFailure) throw error;

        logger.warn('Deferred draft pick expiry scheduling; serving persisted state', {
          draftId: token.draftId,
          leagueId: token.leagueId,
          schedulingVersion: token.stateRevision,
          error: error instanceof Error ? error.message : String(error),
        });
        incCounter(METRICS.draftClockSchedulingDeferred, 1, { reason: 'scheduling_failed' });
        return { receipt: null, repaired, schedulingDeferred: true };
      }
      schedulingCooldownUntil = 0;
      const acceptedAt = new Date();

      const current = await draftRepository.read((client) =>
        draftRepository.getLiveDraftPickExpirySchedule(client, draftId)
      );
      if (!current) {
        return { receipt: null, repaired, schedulingDeferred: false };
      }
      if (scheduleMatchesToken(current, token)) {
        const receipt: DraftClockScheduleReceipt = {
          token,
          jobId: getDraftPickExpiryVersionedJobId(token.draftId, token.stateRevision),
          acceptedAt,
          repaired,
        };
        logger.info('Draft clock revision is ready', {
          draftId: token.draftId,
          leagueId: token.leagueId,
          currentPick: token.currentPick,
          schedulingVersion: token.stateRevision,
          jobId: receipt.jobId,
          repaired,
        });
        return { receipt, repaired, schedulingDeferred: false };
      }

      logger.info('Retrying draft clock coordination after a concurrent transition', {
        draftId,
        attempt,
        scheduledRevision: token.stateRevision,
        currentRevision: current.schedulingVersion,
      });
    }

    throw new Error(`Draft clock changed during ${MAX_COORDINATION_ATTEMPTS} scheduling attempts`);
  }
}

export const draftClockCoordinator = new DraftClockCoordinator();
