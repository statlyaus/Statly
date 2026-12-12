import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({
  convergeDraft: vi.fn(),
  schedulePickExpiry: vi.fn(),
  read: vi.fn(),
  getLiveDraftPickExpirySchedule: vi.fn(),
  incCounter: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/logger', () => ({ logger: dependencies.logger }));
vi.mock('@/server/metrics', () => ({
  METRICS: {
    draftClockConvergence: 'draft_clock_convergence_total',
    draftClockSchedulingDeferred: 'draft_clock_scheduling_deferred_total',
  },
  incCounter: dependencies.incCounter,
}));
vi.mock('@/server/queue/draftQueue', () => ({
  getDraftPickExpiryVersionedJobId: (draftId: string, revision: number) => `${draftId}:${revision}`,
}));
vi.mock('@/server/draft/repository/DraftRepository', () => ({
  draftRepository: {
    read: dependencies.read,
    getLiveDraftPickExpirySchedule: dependencies.getLiveDraftPickExpirySchedule,
  },
}));
vi.mock('@/server/draft/services/DraftClockConvergenceService', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/server/draft/services/DraftClockConvergenceService')
  >()),
  draftClockConvergenceService: { convergeDraft: dependencies.convergeDraft },
}));
vi.mock('@/server/draft/services/DraftScheduler', () => ({
  draftScheduler: { schedulePickExpiry: dependencies.schedulePickExpiry },
}));

import { DraftClockCoordinator } from '@/server/draft/services/DraftClockCoordinator';

const schedule = {
  draftId: 'draft-1',
  leagueId: 'league-1',
  currentPick: 4,
  schedulingVersion: 9,
  pickStartedAt: new Date('2026-06-14T12:00:00.000Z'),
  pickDeadlineAt: new Date('2026-06-14T12:02:00.000Z'),
  pausedRemainingSeconds: null,
  startedAt: new Date('2026-06-14T11:00:00.000Z'),
  lastPickOverall: 3,
  lastPickMadeAt: new Date('2026-06-14T12:00:00.000Z'),
  pickSeconds: 120,
  clockDurationSeconds: 120,
  allowAutoPick: true,
};

const redisDown = new Error('Command timed out');

// The scheduling cooldown is process-wide, so each test starts a minute after the last one.
let now = new Date('2026-06-14T12:00:00.000Z').getTime();

describe('DraftClockCoordinator', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    now += 60_000;
    vi.setSystemTime(now);
    dependencies.convergeDraft.mockResolvedValue({ schedule, repaired: false });
    dependencies.read.mockImplementation((work: (client: unknown) => unknown) => work({}));
    dependencies.getLiveDraftPickExpirySchedule.mockResolvedValue(schedule);
    dependencies.schedulePickExpiry.mockResolvedValue(undefined);
  });

  it('returns a receipt once the job for the current revision is accepted', async () => {
    const ready = await new DraftClockCoordinator().ensureReady('draft-1');

    expect(ready).toMatchObject({
      repaired: false,
      schedulingDeferred: false,
      receipt: { jobId: 'draft-1:9', token: { stateRevision: 9 } },
    });
  });

  it('schedules no expiry job when auto-pick is off, but still returns a receipt for the revision', async () => {
    const autoPickOff = { ...schedule, allowAutoPick: false };
    dependencies.convergeDraft.mockResolvedValue({ schedule: autoPickOff, repaired: false });

    const ready = await new DraftClockCoordinator().ensureReady('draft-1', {
      tolerateSchedulingFailure: true,
    });

    expect(dependencies.schedulePickExpiry).not.toHaveBeenCalled();
    expect(ready).toMatchObject({
      repaired: false,
      schedulingDeferred: false,
      receipt: { jobId: null, token: { stateRevision: 9, currentPick: 4 } },
    });
  });

  it('skips Redis entirely for an auto-pick-off draft, even during a scheduling cooldown', async () => {
    const coordinator = new DraftClockCoordinator();
    dependencies.schedulePickExpiry.mockRejectedValueOnce(redisDown);
    await coordinator.ensureReady('draft-1', { tolerateSchedulingFailure: true });

    const autoPickOff = { ...schedule, allowAutoPick: false };
    dependencies.convergeDraft.mockResolvedValue({ schedule: autoPickOff, repaired: false });
    const ready = await coordinator.ensureReady('draft-1', { tolerateSchedulingFailure: true });

    expect(dependencies.schedulePickExpiry).toHaveBeenCalledTimes(1);
    expect(ready.schedulingDeferred).toBe(false);
    expect(ready.receipt?.token.stateRevision).toBe(9);
  });

  it('defers scheduling instead of throwing when a tolerant read hits a Redis failure', async () => {
    dependencies.schedulePickExpiry.mockRejectedValue(redisDown);

    const ready = await new DraftClockCoordinator().ensureReady('draft-1', {
      tolerateSchedulingFailure: true,
    });

    expect(ready).toEqual({ receipt: null, repaired: false, schedulingDeferred: true });
    expect(dependencies.logger.warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ draftId: 'draft-1', schedulingVersion: 9 })
    );
    expect(dependencies.incCounter).toHaveBeenCalledWith(
      'draft_clock_scheduling_deferred_total',
      1,
      { reason: 'scheduling_failed' }
    );
  });

  it('still throws a scheduling failure for callers that did not opt in', async () => {
    dependencies.schedulePickExpiry.mockRejectedValue(redisDown);

    await expect(new DraftClockCoordinator().ensureReady('draft-1')).rejects.toBe(redisDown);
  });

  it('skips Redis for tolerant reads during the cooldown, then tries again once it ends', async () => {
    const coordinator = new DraftClockCoordinator();
    dependencies.schedulePickExpiry.mockRejectedValueOnce(redisDown);

    await coordinator.ensureReady('draft-1', { tolerateSchedulingFailure: true });
    const second = await coordinator.ensureReady('draft-1', { tolerateSchedulingFailure: true });

    expect(second).toEqual({ receipt: null, repaired: false, schedulingDeferred: true });
    expect(dependencies.schedulePickExpiry).toHaveBeenCalledTimes(1);
    expect(dependencies.convergeDraft).toHaveBeenCalledTimes(2);
    expect(dependencies.incCounter).toHaveBeenCalledWith(
      'draft_clock_scheduling_deferred_total',
      1,
      { reason: 'cooldown' }
    );

    vi.setSystemTime(now + 10_001);
    const third = await coordinator.ensureReady('draft-1', { tolerateSchedulingFailure: true });

    expect(dependencies.schedulePickExpiry).toHaveBeenCalledTimes(2);
    expect(third.schedulingDeferred).toBe(false);
    expect(third.receipt?.token.stateRevision).toBe(9);
  });

  it('keeps trying Redis during the cooldown for callers that did not opt in', async () => {
    const coordinator = new DraftClockCoordinator();
    dependencies.schedulePickExpiry.mockRejectedValueOnce(redisDown);

    await coordinator.ensureReady('draft-1', { tolerateSchedulingFailure: true });
    const reconciled = await coordinator.ensureReady('draft-1');

    expect(dependencies.schedulePickExpiry).toHaveBeenCalledTimes(2);
    expect(reconciled.receipt?.token.stateRevision).toBe(9);

    // That success ended the cooldown, so the next tolerant read schedules again.
    await coordinator.ensureReady('draft-1', { tolerateSchedulingFailure: true });
    expect(dependencies.schedulePickExpiry).toHaveBeenCalledTimes(3);
  });

  it('still throws a convergence (Prisma) failure for tolerant reads', async () => {
    const prismaDown = new Error('Can not reach database server');
    dependencies.convergeDraft.mockRejectedValue(prismaDown);

    await expect(
      new DraftClockCoordinator().ensureReady('draft-1', { tolerateSchedulingFailure: true })
    ).rejects.toBe(prismaDown);
    expect(dependencies.schedulePickExpiry).not.toHaveBeenCalled();
  });
});
