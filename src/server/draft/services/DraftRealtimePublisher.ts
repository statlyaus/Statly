import { randomUUID } from 'node:crypto';

import { Prisma } from '@prisma/client';

import { logger } from '@/lib/logger';
import { publishLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';
import { incCounter, METRICS } from '@/server/metrics';
import { sendPushesNow } from '@/server/notifications/pushDispatcher';
import { onTheClockPushKey } from '@/server/notifications/pushOutbox';
import type { CanonicalLiveDraftState } from '@/services/realtime/draftStateWire';

import { draftRepository } from '../repository/DraftRepository';
import { draftClockCoordinator } from './DraftClockCoordinator';
import { buildDraftRealtimeV2Envelope } from './DraftRealtimeEnvelopeService';
import { draftRealtimeDispatcher } from './DraftRealtimeDispatcher';
import { draftProjectionService } from './DraftProjectionService';

import type {
  DraftCommandResult,
  DraftLifecycleEventPayload,
  DraftOutboxEventRecord,
  DraftPickEventPayload,
} from '../domain/draftTypes';

function isDraftPickEventPayload(payload: unknown): payload is DraftPickEventPayload {
  return Boolean(
    payload &&
    typeof payload === 'object' &&
    'player' in payload &&
    'member' in payload &&
    'overall' in payload
  );
}

function isDraftLifecycleEventPayload(payload: unknown): payload is DraftLifecycleEventPayload {
  return Boolean(
    payload &&
    typeof payload === 'object' &&
    'status' in payload &&
    'schedulingVersion' in payload &&
    'durationSeconds' in payload &&
    'serverNow' in payload
  );
}

// A flush re-claims its draft after publishing, so an event written meanwhile (a pick made while
// another flush held the claim, or a clock repair written during this one) leaves now rather than
// on the next sweep. The bound stops one flush spinning on a busy draft; the sweep takes the rest.
const DRAFT_FLUSH_MAX_ROUNDS = 5;

/** A pick's answer waits for this, so a slow push service gets less time than other events give it. */
const ON_THE_CLOCK_PUSH_WAIT_MS = 1_000;

type FlushSource = 'command' | 'draft' | 'batch';

export class DraftRealtimePublisher {
  private readonly processLockerId = `${process.pid}-${randomUUID()}`;
  private readonly claimTtlMs = Number(process.env.DRAFT_EVENT_CLAIM_TTL_MS || 15000);

  // Each flush claims under its own id, so two flushes in one process never publish or mark each
  // other's rows, and a holder whose claim expired cannot mark rows another flush now owns.
  private newFlushLockerId(): string {
    return `${this.processLockerId}:${randomUUID()}`;
  }

  private recordFlush(
    source: FlushSource,
    outcome: 'empty' | 'success' | 'failed',
    eventCount: number
  ): void {
    incCounter(METRICS.draftOutboxFlushes, 1, { source, outcome });
    if (eventCount > 0 && outcome !== 'empty') {
      incCounter(METRICS.draftOutboxEvents, eventCount, {
        outcome: outcome === 'success' ? 'published' : 'failed',
      });
    }
  }

  private async emitEvent(record: DraftOutboxEventRecord): Promise<void> {
    const { draftId, event, payload } = record;

    switch (event) {
      case 'draft:pick-made':
      case 'draft:auto-pick':
        if (isDraftPickEventPayload(payload)) {
          await draftRealtimeDispatcher.publishDraftEvent(draftId, event, payload);
        } else {
          logger.warn('Skipping draft pick event without payload', { draftId, event });
        }
        return;
      case 'draft:paused':
      case 'draft:resumed':
        await draftRealtimeDispatcher.publishDraftEvent(
          draftId,
          event,
          isDraftLifecycleEventPayload(payload) ? payload : undefined
        );
        return;
      case 'draft:completed':
        await draftRealtimeDispatcher.publishDraftEvent(draftId, event);
        return;
      // An undone pick and a lobby opening reach v1 rooms as the authoritative state their
      // publishState intent sends.
      case 'draft:pick-undone':
      case 'draft:lobby-opened':
      case 'draft:started':
      case 'draft:clock-repaired':
      case 'draft:queue-updated':
        return;
      default: {
        const exhaustiveCheck: never = event;
        return exhaustiveCheck;
      }
    }
  }

  private async claimPendingDraftEvents(
    draftId: string,
    lockerId: string
  ): Promise<DraftOutboxEventRecord[]> {
    return draftRepository.transaction(
      async (tx) => {
        await draftRepository.releaseStaleDraftEventClaims(
          tx,
          new Date(Date.now() - this.claimTtlMs),
          draftId
        );
        const pending = await draftRepository.listPendingDraftEvents(tx, draftId);
        const eventIds = pending.map((event) => event.id);
        // An empty list means nothing is pending or another flush holds the draft's events; that
        // flush re-checks the draft after it publishes.
        if (eventIds.length === 0) return [];
        await draftRepository.claimDraftEvents(tx, { eventIds, lockerId, lockedAt: new Date() });
        return draftRepository.listClaimedDraftEvents(tx, {
          lockerId,
          draftId,
          eventIds,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );
  }

  private async claimPendingDraftEventsBatch(
    limit: number,
    lockerId: string
  ): Promise<DraftOutboxEventRecord[]> {
    return draftRepository.transaction(
      async (tx) => {
        await draftRepository.releaseStaleDraftEventClaims(
          tx,
          new Date(Date.now() - this.claimTtlMs)
        );
        const pending = await draftRepository.listPendingDraftEventsBatch(tx, limit);
        const eventIds = pending.map((event) => event.id);
        await draftRepository.claimDraftEvents(tx, { eventIds, lockerId, lockedAt: new Date() });
        return draftRepository.listClaimedDraftEvents(tx, { lockerId, eventIds });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );
  }

  // A mark that updates fewer rows than were claimed lost them to a flush that reclaimed them after
  // this claim expired. Those rows are that flush's to publish, so this one only reports it.
  private warnOnLostClaims(
    outcome: 'published' | 'failed',
    lockerId: string,
    claimed: number,
    updated: number
  ): void {
    if (updated < claimed) {
      logger.warn('Draft outbox rows were reclaimed by another flush before this one marked them', {
        outcome,
        lockerId,
        claimed,
        updated,
      });
    }
  }

  private async markOutboxPublished(eventIds: string[], lockerId: string): Promise<void> {
    if (eventIds.length === 0) return;
    const updated = await draftRepository.transaction(
      (tx) => draftRepository.markDraftEventsPublished(tx, { eventIds, lockerId }),
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );
    this.warnOnLostClaims('published', lockerId, eventIds.length, updated);
  }

  private async markOutboxFailed(
    eventIds: string[],
    lockerId: string,
    errorMessage: string
  ): Promise<void> {
    if (eventIds.length === 0) return;
    const updated = await draftRepository.transaction(
      (tx) => draftRepository.markDraftEventsFailed(tx, { eventIds, lockerId, errorMessage }),
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );
    this.warnOnLostClaims('failed', lockerId, eventIds.length, updated);
  }

  private async publishSocialDraftActivity(events: DraftOutboxEventRecord[]): Promise<void> {
    const pickEvents = events.filter(
      (
        event
      ): event is DraftOutboxEventRecord & {
        payload: DraftPickEventPayload;
      } =>
        (event.event === 'draft:pick-made' || event.event === 'draft:auto-pick') &&
        isDraftPickEventPayload(event.payload)
    );
    if (pickEvents.length === 0) return;

    // A retried pick can post after the league has started its next season.
    const seasonIds = await draftRepository.read((tx) =>
      draftRepository.listDraftSeasonIds(tx, [...new Set(pickEvents.map((event) => event.draftId))])
    );
    await Promise.all(
      pickEvents.map((event) =>
        publishLeagueSystemMessage({
          leagueId: event.leagueId,
          seasonId: seasonIds.get(event.draftId),
          eventType: 'PLAYER_DRAFTED',
          relatedEntityId: event.payload.id || event.id,
          content: `${event.payload.member.displayName} drafted ${event.payload.player.name}.`,
        })
      )
    );
  }

  private async buildSchedulingReadyState(
    draftId: string
  ): Promise<CanonicalLiveDraftState | null> {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const ready = await draftClockCoordinator.ensureReady(draftId);
      const state = await draftProjectionService.buildAuthoritativeDraftState(draftId);
      if (!state || state.status !== 'LIVE') {
        return state;
      }
      if (ready.receipt?.token.stateRevision === state.clock.revision) {
        return state;
      }

      logger.info('Retrying realtime state preparation after a concurrent clock transition', {
        draftId,
        attempt,
        scheduledRevision: ready.receipt?.token.stateRevision,
        projectedRevision: state.clock.revision,
      });
      incCounter(METRICS.draftRealtimeStatePreparationRetries, 1, {
        reason: 'concurrent_clock_transition',
      });
    }

    throw new Error(`Draft changed while preparing schedulable realtime state: ${draftId}`);
  }

  private async prepareStateIntent(
    event: DraftOutboxEventRecord
  ): Promise<CanonicalLiveDraftState | null> {
    const state = await this.buildSchedulingReadyState(event.draftId);
    if (!state) {
      throw new Error(`Draft state unavailable for outbox publish: ${event.draftId}`);
    }

    if (event.clockRevision !== null && event.clockRevision !== state.clock.revision) {
      logger.info('Skipping stale outbox state intent after coordinating the current clock', {
        draftId: event.draftId,
        sequence: event.sequence,
        eventRevision: event.clockRevision,
        currentRevision: state.clock.revision,
      });
      return null;
    }

    return state;
  }

  private async drainOutboxEvents(
    events: DraftOutboxEventRecord[]
  ): Promise<CanonicalLiveDraftState | null> {
    if (events.length === 0) {
      return null;
    }

    let publishedState: CanonicalLiveDraftState | null = null;

    for (const event of events) {
      const state = event.publishState ? await this.prepareStateIntent(event) : null;
      await this.emitEvent(event);
      const envelope = buildDraftRealtimeV2Envelope(event, state);
      if (envelope) {
        await draftRealtimeDispatcher.publishV2Event(envelope);
      }

      if (state) {
        await draftRealtimeDispatcher.publishState(state);
        publishedState = state;
      }
    }

    return publishedState;
  }

  // Publishes one claimed set, then marks it. A failure marks the set failed and rethrows.
  private async publishClaimed(
    events: DraftOutboxEventRecord[],
    lockerId: string,
    source: FlushSource
  ): Promise<CanonicalLiveDraftState | null> {
    try {
      const state = await this.drainOutboxEvents(events);
      await this.publishSocialDraftActivity(events);
      await this.markOutboxPublished(
        events.map((event) => event.id),
        lockerId
      );
      this.recordFlush(source, 'success', events.length);
      return state;
    } catch (error) {
      this.recordFlush(source, 'failed', events.length);
      await this.markOutboxFailed(
        events.map((event) => event.id),
        lockerId,
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  // Re-claims a draft after a published round until nothing is pending. These events belong to no
  // caller, so a failure here is marked and left to the sweep rather than thrown.
  private async drainFollowUpRounds(
    draftId: string,
    lockerId: string,
    source: FlushSource,
    roundsUsed: number
  ): Promise<{ state: CanonicalLiveDraftState | null; published: number }> {
    let latestState: CanonicalLiveDraftState | null = null;
    let published = 0;
    for (let round = roundsUsed; round < DRAFT_FLUSH_MAX_ROUNDS; round += 1) {
      let events: DraftOutboxEventRecord[] = [];
      try {
        events = await this.claimPendingDraftEvents(draftId, lockerId);
        if (events.length === 0) return { state: latestState, published };
        latestState = (await this.publishClaimed(events, lockerId, source)) ?? latestState;
        published += events.length;
      } catch (error) {
        logger.warn('Draft outbox follow-up round failed; the sweep will retry it', {
          draftId,
          eventCount: events.length,
          error: error instanceof Error ? error.message : String(error),
        });
        return { state: latestState, published };
      }
    }

    logger.warn('Draft outbox flush stopped after its maximum rounds; the sweep takes the rest', {
      draftId,
      rounds: DRAFT_FLUSH_MAX_ROUNDS,
    });
    return { state: latestState, published };
  }

  private async flushDraft(
    draftId: string,
    source: 'command' | 'draft'
  ): Promise<CanonicalLiveDraftState | null> {
    const lockerId = this.newFlushLockerId();
    const events = await this.claimPendingDraftEvents(draftId, lockerId);
    if (events.length === 0) {
      this.recordFlush(source, 'empty', 0);
      return null;
    }

    const state = await this.publishClaimed(events, lockerId, source);
    const followUp = await this.drainFollowUpRounds(draftId, lockerId, source, 1);
    return followUp.state ?? state;
  }

  /** Tells the room, and alongside it the phone of the coach now on the clock. */
  async publishCommandResult<TData>(
    result: DraftCommandResult<TData>
  ): Promise<CanonicalLiveDraftState | null> {
    const [state] = await Promise.all([
      this.flushDraft(result.draftId, 'command'),
      result.isComplete
        ? undefined
        : sendPushesNow([onTheClockPushKey(result.draftId, result.currentPick)], {
            waitMs: ON_THE_CLOCK_PUSH_WAIT_MS,
          }),
    ]);
    return state;
  }

  async flushPendingDraftEvents(draftId: string): Promise<CanonicalLiveDraftState | null> {
    return this.flushDraft(draftId, 'draft');
  }

  async flushPendingDraftEventsBatch(limit = 50): Promise<number> {
    const lockerId = this.newFlushLockerId();
    const outboxEvents = await this.claimPendingDraftEventsBatch(limit, lockerId);
    if (outboxEvents.length === 0) {
      this.recordFlush('batch', 'empty', 0);
      return 0;
    }

    // Each draft drains on its own, so an event that keeps failing holds back only its own draft.
    const eventsByDraft = new Map<string, DraftOutboxEventRecord[]>();
    for (const event of outboxEvents) {
      eventsByDraft.set(event.draftId, [...(eventsByDraft.get(event.draftId) ?? []), event]);
    }

    const publishedIds: string[] = [];
    const publishedDraftIds: string[] = [];
    let firstError: unknown = null;
    for (const [draftId, draftEvents] of eventsByDraft) {
      try {
        await this.drainOutboxEvents(draftEvents);
        await this.publishSocialDraftActivity(draftEvents);
        publishedIds.push(...draftEvents.map((event) => event.id));
        publishedDraftIds.push(draftId);
      } catch (error) {
        this.recordFlush('batch', 'failed', draftEvents.length);
        await this.markOutboxFailed(
          draftEvents.map((event) => event.id),
          lockerId,
          error instanceof Error ? error.message : String(error)
        );
        firstError ??= error;
      }
    }

    let publishedCount = publishedIds.length;
    if (publishedIds.length > 0) {
      await this.markOutboxPublished(publishedIds, lockerId);
      this.recordFlush('batch', 'success', publishedIds.length);
      for (const draftId of publishedDraftIds) {
        const followUp = await this.drainFollowUpRounds(draftId, lockerId, 'batch', 1);
        publishedCount += followUp.published;
      }
    }
    if (firstError) throw firstError;
    return publishedCount;
  }

  async publishDraftState(draftId: string): Promise<CanonicalLiveDraftState | null> {
    const state = await this.buildSchedulingReadyState(draftId);
    if (!state) {
      logger.warn('Unable to publish authoritative draft state', { draftId });
      return null;
    }

    await draftRealtimeDispatcher.publishState(state);
    return state;
  }
}

export const draftRealtimePublisher = new DraftRealtimePublisher();
