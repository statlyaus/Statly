import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  draftRepository,
  draftApplicationService,
  draftRealtimePublisher,
  draftExpiryReconciler,
  draftQueue,
  logger,
  publishLeagueSystemMessage,
} = vi.hoisted(() => ({
  draftRepository: {
    read: vi.fn(),
    listScheduledDraftsDueToStart: vi.fn(),
  },
  draftApplicationService: { startDraft: vi.fn() },
  draftRealtimePublisher: { publishCommandResult: vi.fn() },
  draftExpiryReconciler: { reconcileDraft: vi.fn() },
  draftQueue: { add: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  publishLeagueSystemMessage: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({ logger }));
vi.mock('@/server/draft/repository/DraftRepository', () => ({ draftRepository }));
vi.mock('@/server/draft/services/DraftApplicationService', () => ({ draftApplicationService }));
vi.mock('@/server/draft/services/DraftRealtimePublisher', () => ({ draftRealtimePublisher }));
vi.mock('@/server/draft/services/DraftExpiryReconciler', () => ({ draftExpiryReconciler }));
vi.mock('@/server/leagues/social/socialSystemEvents', () => ({ publishLeagueSystemMessage }));
vi.mock('@/server/queue/draftQueue', () => ({
  draftQueue,
  getDraftStartJobId: (draftId: string) => `start-job:${draftId}`,
}));

import {
  DraftStartReconciler,
  SCHEDULED_DRAFT_LATE_START_WINDOW_MS,
} from '@/server/draft/services/DraftStartReconciler';

const NOW = new Date('2026-12-12T09:00:00.000Z');
const TICK_MS = 30_000;

function due(draftId: string, startAt: Date) {
  return { draftId, leagueId: `league-${draftId}`, startAt, pickSeconds: 90 };
}

function minutesFromNow(minutes: number) {
  return new Date(NOW.getTime() + minutes * 60 * 1000);
}

describe('DraftStartReconciler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    draftRepository.read.mockImplementation((work: (client: unknown) => unknown) => work({}));
    draftApplicationService.startDraft.mockImplementation(async ({ draftId }) => ({
      draftId,
      data: { status: 'LIVE' },
    }));
    draftRealtimePublisher.publishCommandResult.mockResolvedValue(undefined);
    draftExpiryReconciler.reconcileDraft.mockResolvedValue({});
    draftQueue.add.mockResolvedValue({ id: 'job' });
    publishLeagueSystemMessage.mockResolvedValue({ id: 'message-1' });
  });

  it('asks only for drafts due by the next tick and not past the late window', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([]);

    await new DraftStartReconciler().reconcileDueDrafts({ now: NOW, horizonMs: TICK_MS });

    expect(draftRepository.listScheduledDraftsDueToStart).toHaveBeenCalledWith(
      {},
      {
        dueBy: new Date(NOW.getTime() + TICK_MS),
        notBefore: new Date(NOW.getTime() - SCHEDULED_DRAFT_LATE_START_WINDOW_MS),
      }
    );
  });

  it('starts an overdue draft inside the 15-minute window and arms its first pick timer', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-1', minutesFromNow(-14)),
    ]);

    const result = await new DraftStartReconciler().reconcileDueDrafts({
      now: NOW,
      horizonMs: TICK_MS,
    });

    expect(draftApplicationService.startDraft).toHaveBeenCalledWith({ draftId: 'draft-1' });
    expect(draftRealtimePublisher.publishCommandResult).toHaveBeenCalledWith({
      draftId: 'draft-1',
      data: { status: 'LIVE' },
    });
    expect(draftExpiryReconciler.reconcileDraft).toHaveBeenCalledWith('draft-1');
    expect(result).toMatchObject({ started: 1, failed: 0 });
  });

  it('starts a draft exactly at its start time', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([due('draft-1', NOW)]);

    await new DraftStartReconciler().reconcileDueDrafts({ now: NOW, horizonMs: TICK_MS });

    expect(draftApplicationService.startDraft).toHaveBeenCalledWith({ draftId: 'draft-1' });
  });

  it('still arms the pick timer when publishing the start fails', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-1', minutesFromNow(-1)),
    ]);
    draftRealtimePublisher.publishCommandResult.mockRejectedValue(new Error('redis down'));

    const result = await new DraftStartReconciler().reconcileDueDrafts({
      now: NOW,
      horizonMs: TICK_MS,
    });

    expect(draftExpiryReconciler.reconcileDraft).toHaveBeenCalledWith('draft-1');
    expect(result).toMatchObject({ started: 1, failed: 0 });
  });

  it('leaves a draft more than 15 minutes late for the commissioner', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-1', minutesFromNow(-16)),
    ]);

    const result = await new DraftStartReconciler().reconcileDueDrafts({
      now: NOW,
      horizonMs: TICK_MS,
    });

    expect(draftApplicationService.startDraft).not.toHaveBeenCalled();
    expect(draftQueue.add).not.toHaveBeenCalled();
    expect(result).toMatchObject({ started: 0, skipped: 1 });
  });

  it('enqueues the delayed start job for a draft due before the next tick', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-1', new Date(NOW.getTime() + 20_000)),
    ]);

    const result = await new DraftStartReconciler().reconcileDueDrafts({
      now: NOW,
      horizonMs: TICK_MS,
    });

    expect(draftApplicationService.startDraft).not.toHaveBeenCalled();
    expect(draftQueue.add).toHaveBeenCalledWith(
      'start-draft',
      {
        kind: 'draft:start',
        draftId: 'draft-1',
        leagueId: 'league-draft-1',
        pickClock: 90_000,
      },
      expect.objectContaining({ jobId: 'start-job:draft-1', delay: 20_000 })
    );
    expect(result).toMatchObject({ enqueued: 1 });
  });

  it('logs a start refusal once per draft and start time, not on every tick', async () => {
    const startAt = minutesFromNow(-2);
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([due('draft-1', startAt)]);
    draftApplicationService.startDraft.mockRejectedValue(
      new Error('bad_request:Some refusal wording another change may rewrite')
    );
    const reconciler = new DraftStartReconciler();

    const first = await reconciler.reconcileDueDrafts({ now: NOW, horizonMs: TICK_MS });
    await reconciler.reconcileDueDrafts({
      now: new Date(NOW.getTime() + TICK_MS),
      horizonMs: TICK_MS,
    });

    expect(draftApplicationService.startDraft).toHaveBeenCalledTimes(2);
    const refusalLogs = logger.warn.mock.calls.filter(
      ([message]) => message === 'Scheduled draft could not start'
    );
    expect(refusalLogs).toHaveLength(1);
    expect(refusalLogs[0][1]).toMatchObject({
      draftId: 'draft-1',
      startAt: startAt.toISOString(),
      reason: 'bad_request:Some refusal wording another change may rewrite',
    });
    expect(first).toMatchObject({ refused: 1, failed: 0 });

    // A new start time is a new attempt, so its refusal is logged again.
    const movedStartAt = minutesFromNow(-1);
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([due('draft-1', movedStartAt)]);
    await reconciler.reconcileDueDrafts({ now: NOW, horizonMs: TICK_MS });

    expect(
      logger.warn.mock.calls.filter(([message]) => message === 'Scheduled draft could not start')
    ).toHaveLength(2);
  });

  it('tells the league, commissioner included, why the scheduled start was refused, once', async () => {
    const startAt = minutesFromNow(-2);
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([due('draft-1', startAt)]);
    draftApplicationService.startDraft.mockRejectedValue(
      new Error('bad_request:At least 4 teams are required to run a draft.')
    );
    const reconciler = new DraftStartReconciler();

    await reconciler.reconcileDueDrafts({ now: NOW, horizonMs: TICK_MS });
    await reconciler.reconcileDueDrafts({
      now: new Date(NOW.getTime() + TICK_MS),
      horizonMs: TICK_MS,
    });

    expect(publishLeagueSystemMessage).toHaveBeenCalledTimes(1);
    expect(publishLeagueSystemMessage).toHaveBeenCalledWith({
      leagueId: 'league-draft-1',
      eventType: 'DRAFT_START_REFUSED',
      relatedEntityId: `draft-1:${startAt.getTime()}`,
      content:
        "The draft didn't start at its scheduled time. At least 4 teams are required to run a draft. The commissioner can fix this and press Start, or set a new start time.",
      context: {
        draftId: 'draft-1',
        draftStartAt: startAt.toISOString(),
        reason: 'At least 4 teams are required to run a draft.',
      },
    });
  });

  it('ends a refusal reason without a full stop with one', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-1', minutesFromNow(-1)),
    ]);
    draftApplicationService.startDraft.mockRejectedValue(
      new Error('bad_request:Draft configuration is incomplete')
    );

    await new DraftStartReconciler().reconcileDueDrafts({ now: NOW, horizonMs: TICK_MS });

    expect(publishLeagueSystemMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining(' Draft configuration is incomplete. The commissioner'),
      })
    );
  });

  it('retries the league post on the next tick when it fails', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-1', minutesFromNow(-1)),
    ]);
    draftApplicationService.startDraft.mockRejectedValue(
      new Error('bad_request:At least 4 teams are required to run a draft.')
    );
    publishLeagueSystemMessage.mockRejectedValueOnce(new Error('database blip'));
    const reconciler = new DraftStartReconciler();

    const first = await reconciler.reconcileDueDrafts({ now: NOW, horizonMs: TICK_MS });
    await reconciler.reconcileDueDrafts({
      now: new Date(NOW.getTime() + TICK_MS),
      horizonMs: TICK_MS,
    });

    expect(first).toMatchObject({ refused: 1, failed: 0 });
    expect(publishLeagueSystemMessage).toHaveBeenCalledTimes(2);
  });

  it('treats a draft another worker already started as a lost race, not a refusal', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-1', minutesFromNow(-1)),
    ]);
    draftApplicationService.startDraft.mockRejectedValue(
      new Error('bad_request:Draft draft-1 is not in a startable state: LIVE')
    );

    const result = await new DraftStartReconciler().reconcileDueDrafts({
      now: NOW,
      horizonMs: TICK_MS,
    });

    expect(result).toMatchObject({ refused: 0, skipped: 1 });
    expect(publishLeagueSystemMessage).not.toHaveBeenCalled();
  });

  it('keeps going past a draft whose start throws', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-broken', minutesFromNow(-1)),
      due('draft-ok', minutesFromNow(-1)),
    ]);
    draftApplicationService.startDraft.mockImplementation(async ({ draftId }) => {
      if (draftId === 'draft-broken') throw new Error('database exploded');
      return { draftId, data: { status: 'LIVE' } };
    });

    const result = await new DraftStartReconciler().reconcileDueDrafts({
      now: NOW,
      horizonMs: TICK_MS,
    });

    expect(draftApplicationService.startDraft).toHaveBeenCalledWith({ draftId: 'draft-ok' });
    expect(draftExpiryReconciler.reconcileDraft).toHaveBeenCalledWith('draft-ok');
    expect(draftExpiryReconciler.reconcileDraft).not.toHaveBeenCalledWith('draft-broken');
    expect(result).toMatchObject({ started: 1, failed: 1 });
  });

  it('keeps going past a draft whose start job cannot be enqueued', async () => {
    draftRepository.listScheduledDraftsDueToStart.mockResolvedValue([
      due('draft-soon', new Date(NOW.getTime() + 10_000)),
      due('draft-now', minutesFromNow(-1)),
    ]);
    draftQueue.add.mockRejectedValue(new Error('redis down'));

    const result = await new DraftStartReconciler().reconcileDueDrafts({
      now: NOW,
      horizonMs: TICK_MS,
    });

    expect(draftApplicationService.startDraft).toHaveBeenCalledWith({ draftId: 'draft-now' });
    expect(result).toMatchObject({ started: 1, failed: 1 });
  });
});
