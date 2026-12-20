import { DRAFT_JOB_OPTIONS, SCHEDULED_DRAFT_LATE_START_WINDOW_MS } from '@/lib/constants/draft';
import { logger } from '@/lib/logger';
import { publishLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';
import { draftQueue, getDraftStartJobId } from '@/server/queue/draftQueue';

import { draftRepository, type ScheduledDraftStartCandidate } from '../repository/DraftRepository';
import { draftApplicationService } from './DraftApplicationService';
import { draftExpiryReconciler } from './DraftExpiryReconciler';
import { draftRealtimePublisher } from './DraftRealtimePublisher';

export { SCHEDULED_DRAFT_LATE_START_WINDOW_MS };

const DEFAULT_HORIZON_MS = 30 * 1000;

/** Activity feed event type of the post that says why a scheduled draft did not start. */
export const DRAFT_START_REFUSED_EVENT_TYPE = 'DRAFT_START_REFUSED';

/** The league Activity post for a refused scheduled start; `reason` is startDraft's refusal. */
export function draftStartRefusedContent(reason: string): string {
  const sentence = /[.!?]$/.test(reason) ? reason : `${reason}.`;
  return `The draft didn't start at its scheduled time. ${sentence} The commissioner can fix this and press Start, or set a new start time.`;
}

export type ScheduledStartTiming = 'unscheduled' | 'early' | 'due' | 'too-late';

/**
 * Where `now` sits against a draft's start time. A draft may start from its start time (less
 * `earlyToleranceMs`) until SCHEDULED_DRAFT_LATE_START_WINDOW_MS after it; past that it waits for
 * the commissioner to press Start or set a new time (owner decision, 2026-12-12).
 */
export function classifyScheduledStart(
  startAt: Date | null,
  now: Date,
  earlyToleranceMs = 0
): ScheduledStartTiming {
  if (!startAt) return 'unscheduled';
  const startMs = startAt.getTime();
  const nowMs = now.getTime();
  if (nowMs < startMs - earlyToleranceMs) return 'early';
  if (nowMs > startMs + SCHEDULED_DRAFT_LATE_START_WINDOW_MS) return 'too-late';
  return 'due';
}

export type DraftStartReconciliationResult = {
  started: number;
  enqueued: number;
  refused: number;
  skipped: number;
  failed: number;
};

type StartOutcome = keyof DraftStartReconciliationResult;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// startDraft refuses a draft that has left SCHEDULED. The candidate list said SCHEDULED, so another
// worker or the commissioner started it in between: a lost race, not a refusal to report.
function isAlreadyStarted(message: string, draftId: string): boolean {
  return message.startsWith(`bad_request:Draft ${draftId} is not in a startable state`);
}

/**
 * The worker's backstop for scheduled draft starts. BullMQ start jobs can be lost (retries
 * exhausted, Redis data loss, a failed enqueue), so every tick this reads SCHEDULED drafts from
 * Prisma and either makes sure a start job exists for one due before the next tick, or starts one
 * that is due now. A double start is safe: `startDraft` refuses a draft that is not SCHEDULED and
 * fences the clock version, so this runs on every worker without a lease.
 */
export class DraftStartReconciler {
  // Refusals already posted, keyed by draft and start time, so a refused draft is reported once.
  private readonly reportedRefusals = new Set<string>();

  async reconcileDueDrafts(
    options: { now?: Date; horizonMs?: number } = {}
  ): Promise<DraftStartReconciliationResult> {
    const now = options.now ?? new Date();
    const horizonMs = options.horizonMs ?? DEFAULT_HORIZON_MS;
    const candidates = await draftRepository.read((client) =>
      draftRepository.listScheduledDraftsDueToStart(client, {
        dueBy: new Date(now.getTime() + horizonMs),
        notBefore: new Date(now.getTime() - SCHEDULED_DRAFT_LATE_START_WINDOW_MS),
      })
    );

    const result: DraftStartReconciliationResult = {
      started: 0,
      enqueued: 0,
      refused: 0,
      skipped: 0,
      failed: 0,
    };
    const seenRefusalKeys = new Set<string>();

    // One broken draft must not stop every later draft from starting.
    for (const candidate of candidates) {
      seenRefusalKeys.add(this.refusalKey(candidate));
      let outcome: StartOutcome;
      try {
        outcome = await this.reconcileCandidate(candidate, now);
      } catch (error) {
        logger.warn('Failed to reconcile scheduled draft start', {
          draftId: candidate.draftId,
          leagueId: candidate.leagueId,
          startAt: candidate.startAt.toISOString(),
          error: errorMessage(error),
        });
        outcome = 'failed';
      }
      result[outcome] += 1;
    }

    // Forget refusals for drafts that left the window, so the set stays bounded.
    for (const key of this.reportedRefusals) {
      if (!seenRefusalKeys.has(key)) this.reportedRefusals.delete(key);
    }

    if (candidates.length > 0) {
      logger.info('Reconciled scheduled draft starts', result);
    }
    return result;
  }

  private refusalKey(candidate: ScheduledDraftStartCandidate): string {
    return `${candidate.draftId}:${candidate.startAt.toISOString()}`;
  }

  private async reconcileCandidate(
    candidate: ScheduledDraftStartCandidate,
    now: Date
  ): Promise<StartOutcome> {
    const timing = classifyScheduledStart(candidate.startAt, now);
    if (timing === 'early') {
      await this.ensureStartJob(candidate, now);
      return 'enqueued';
    }
    if (timing !== 'due') return 'skipped';

    const { draftId } = candidate;
    let result: Awaited<ReturnType<typeof draftApplicationService.startDraft>>;
    try {
      result = await draftApplicationService.startDraft({ draftId });
    } catch (error) {
      const message = errorMessage(error);
      if (message.startsWith('conflict:') || isAlreadyStarted(message, draftId)) {
        // Another worker or the commissioner started it first.
        logger.info('Scheduled draft start lost a race', { draftId, reason: message });
        return 'skipped';
      }
      if (message.startsWith('bad_request:')) {
        await this.reportRefusalOnce(candidate, message);
        return 'refused';
      }
      throw error;
    }

    logger.info('Started scheduled draft from the worker start pass', {
      draftId,
      leagueId: candidate.leagueId,
      startAt: candidate.startAt.toISOString(),
      lateByMs: now.getTime() - candidate.startAt.getTime(),
    });

    try {
      await draftRealtimePublisher.publishCommandResult(result);
    } catch (error) {
      // The start is committed with its outbox event; delivery repairs the room.
      logger.warn('Failed to publish scheduled draft start', {
        draftId,
        error: errorMessage(error),
      });
    }

    await draftExpiryReconciler.reconcileDraft(draftId);
    return 'started';
  }

  // `draftQueue.add` with an existing job id is a no-op, so this is safe every tick.
  private async ensureStartJob(candidate: ScheduledDraftStartCandidate, now: Date): Promise<void> {
    const { draftId, leagueId, startAt, pickSeconds } = candidate;
    await draftQueue.add(
      'start-draft',
      { kind: 'draft:start', draftId, leagueId, pickClock: pickSeconds * 1000 },
      {
        ...DRAFT_JOB_OPTIONS,
        delay: Math.max(0, startAt.getTime() - now.getTime()),
        jobId: getDraftStartJobId(draftId),
      }
    );
  }

  /**
   * Tells the league why its draft did not start, in the Activity feed (the channel draft reminders
   * use), so the commissioner learns of it without reading worker logs. The post is keyed by draft
   * and start time, so every worker together posts it once; a failed post is retried next tick.
   */
  private async reportRefusalOnce(
    candidate: ScheduledDraftStartCandidate,
    message: string
  ): Promise<void> {
    const key = this.refusalKey(candidate);
    if (this.reportedRefusals.has(key)) return;
    const { draftId, leagueId, startAt } = candidate;
    const reason = message.slice('bad_request:'.length).trim();
    logger.warn('Scheduled draft could not start', {
      draftId,
      leagueId,
      startAt: startAt.toISOString(),
      reason: message,
    });
    try {
      await publishLeagueSystemMessage({
        leagueId,
        eventType: DRAFT_START_REFUSED_EVENT_TYPE,
        relatedEntityId: `${draftId}:${startAt.getTime()}`,
        content: draftStartRefusedContent(reason),
        context: { draftId, draftStartAt: startAt.toISOString(), reason },
      });
      this.reportedRefusals.add(key);
    } catch (error) {
      logger.warn('Failed to post a scheduled draft start refusal to league activity', {
        draftId,
        leagueId,
        error: errorMessage(error),
      });
    }
  }
}

export const draftStartReconciler = new DraftStartReconciler();
