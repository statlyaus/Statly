import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, redis, logger, fetchMock } = vi.hoisted(() => ({
  prisma: { draft: { findMany: vi.fn() } },
  redis: { set: vi.fn(), eval: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  fetchMock: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma }));
vi.mock('@/lib/logger', () => ({ logger }));
vi.mock('@/server/realtime/scalableConnection', () => ({ getRedisConnection: () => redis }));

import { startDraftWorkerIfNeeded, wakeDraftWorker } from './draftWorkerSwitch';

const JOB = 'projects/p/locations/l/jobs/draft-worker';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** One live draft, so a worker is needed. */
const liveDraft = () =>
  prisma.draft.findMany.mockImplementation(({ where }: { where: { status: string } }) =>
    Promise.resolve(where.status === 'LIVE' ? [{ id: 'draft-1' }] : [])
  );

describe('the draft worker switch', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('DRAFT_WORKER_JOB', JOB);
    liveDraft();
    redis.set.mockResolvedValue('OK');
    redis.eval.mockResolvedValue(1);
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.startsWith('http://metadata') ? json({ access_token: 'token' }) : json({})
      )
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('starts the Cloud Run job with the web service’s own Google token', async () => {
    await expect(startDraftWorkerIfNeeded()).resolves.toBe('started');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]).toMatchObject([
      expect.stringContaining('http://metadata.google.internal/'),
      { headers: { 'Metadata-Flavor': 'Google' } },
    ]);
    expect(fetchMock.mock.calls[1]).toMatchObject([
      `https://run.googleapis.com/v2/${JOB}:run`,
      // An empty body: overriding the job's command would need a wider permission.
      { method: 'POST', body: '{}', headers: { Authorization: 'Bearer token' } },
    ]);
  });

  it('starts nothing when no draft needs a worker', async () => {
    prisma.draft.findMany.mockResolvedValue([]);

    await expect(startDraftWorkerIfNeeded()).resolves.toBe('not-needed');
    expect(redis.set).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('starts nothing while a worker is running or starting', async () => {
    redis.set.mockResolvedValue(null);

    await expect(startDraftWorkerIfNeeded()).resolves.toBe('running');
    expect(redis.set).toHaveBeenCalledWith(
      'draft:worker:running',
      expect.stringMatching(/^starting:/),
      'PX',
      expect.any(Number),
      'NX'
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([undefined, '', '  '])('does nothing when no job is configured (%j)', async (job) => {
    vi.stubEnv('DRAFT_WORKER_JOB', job);

    await expect(startDraftWorkerIfNeeded()).resolves.toBe('off');
    await wakeDraftWorker('draft-1');
    expect(prisma.draft.findMany).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails and lets the next check try again when Google refuses', async () => {
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.startsWith('http://metadata') ? json({ access_token: 'token' }) : json({}, 403)
      )
    );

    await expect(startDraftWorkerIfNeeded()).rejects.toThrow('403');
    // It lets go of its own claim, not of one a worker has taken since.
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringMatching(/redis\.call\('get'.*redis\.call\('del'/s),
      1,
      'draft:worker:running',
      redis.set.mock.calls[0]![1]
    );
  });

  it('wakes the worker for a draft started by hand, and never fails the start', async () => {
    await wakeDraftWorker('draft-1');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockRejectedValue(new Error('network down'));
    await expect(wakeDraftWorker('draft-1')).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(expect.any(String), expect.any(Error), {
      draftId: 'draft-1',
    });
  });

  it('skips waking the worker when a slow-draft deadline is more than 15 minutes away', async () => {
    const fourHoursAhead = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    await wakeDraftWorker('draft-1', fourHoursAhead);
    expect(fetchMock).not.toHaveBeenCalled();

    const fiveMinutesAhead = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    await wakeDraftWorker('draft-1', fiveMinutesAhead);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
