import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WebVitalRecord } from '@/services/webVitalsPersistence';

const queueAddMock = vi.hoisted(() => vi.fn());
const workerProcessors = vi.hoisted(() => [] as Array<(job: unknown) => Promise<void>>);
const writeManyMock = vi.hoisted(() => vi.fn());

vi.mock('bullmq', () => ({
  // Vitest 4 only constructs mocks whose implementation uses `function` or `class`.
  Queue: vi.fn(function () {
    return { add: queueAddMock };
  }),
  Worker: vi.fn(function (_name: string, processor: (job: unknown) => Promise<void>) {
    workerProcessors.push(processor);
    return { on: vi.fn(), close: vi.fn() };
  }),
  QueueEvents: vi.fn(function () {
    return { on: vi.fn(), close: vi.fn() };
  }),
}));
vi.mock('@/server/realtime/scalableConnection', () => ({
  getPublisherClient: () => ({
    set: vi.fn().mockResolvedValue('OK'),
    eval: vi.fn().mockResolvedValue(1),
  }),
  getWorkerClient: () => ({}),
  getQueueEventsClient: () => ({}),
  ScalableRedisConnection: { shutdownInstance: vi.fn() },
}));
vi.mock('@/lib/rateLimit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rateLimit')>()),
  countRateLimitHit: vi.fn().mockResolvedValue({ count: 1, resetAt: Date.now() + 60_000 }),
}));
vi.mock('@/server/monitoring/processSentry', () => ({
  initProcessSentry: vi.fn(),
  reportJobFailure: vi.fn(),
}));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: {} }));
vi.mock('@/services/webVitalsPersistence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/webVitalsPersistence')>()),
  getWebVitalsWriter: () => ({ write: vi.fn(), writeMany: writeManyMock }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { POST } from '@/app/api/analytics/performance/route';
import { createWebVitalsWorker } from '@/server/workers/webVitalsWorker';

let sequence = 0;

function metricRequest(navigationType: string) {
  sequence += 1;
  return new NextRequest('http://localhost:3000/api/analytics/performance', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
      'user-agent': 'vitest-browser',
      'x-forwarded-for': `203.0.113.${sequence}`,
    },
    body: JSON.stringify({
      name: 'LCP',
      value: 2100,
      rating: 'good',
      delta: 2100,
      id: `v4-${sequence}`,
      navigationType,
      sessionId: `session-${sequence}`,
      timestamp: Date.now(),
      url: 'http://localhost:3000/dashboard?private=value',
    }),
  });
}

describe('web-vitals queue: route enqueues, worker consumes, writer stores', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workerProcessors.length = 0;
    vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6379');
    vi.stubEnv('METRICS_BATCH_INTERVAL_MS', '60000');
    queueAddMock.mockResolvedValue({ id: 'queued-job' });
    writeManyMock.mockResolvedValue(undefined);
  });

  // The browser sends the web-vitals library's own navigation types.
  it.each(['navigate', 'reload', 'back-forward', 'back-forward-cache', 'prerender', 'restore'])(
    'stores a %s metric the route queued',
    async (navigationType) => {
      const response = await POST(metricRequest(navigationType));
      expect(response.status).toBe(200);
      expect(queueAddMock).toHaveBeenCalledOnce();
      const [queuedName, queuedData, queuedOptions] = queueAddMock.mock.calls[0] as [
        string,
        unknown,
        { jobId: string },
      ];

      const { batcher } = createWebVitalsWorker({ concurrency: 1 });
      const [processor] = workerProcessors;
      await processor({ id: queuedOptions.jobId, name: queuedName, data: queuedData });
      await batcher.flush();

      expect(writeManyMock).toHaveBeenCalledOnce();
      const [records] = writeManyMock.mock.calls[0] as [WebVitalRecord[]];
      expect(records).toEqual([
        expect.objectContaining({
          name: 'LCP',
          value: 2100,
          navigationType,
          url: 'http://localhost:3000/dashboard',
          userAgent: 'vitest-browser',
          sessionIdHash: expect.stringMatching(/^[a-f0-9]{12}$/),
        }),
      ]);
    }
  );

  it('drops a malformed job without writing it', async () => {
    const { batcher } = createWebVitalsWorker({ concurrency: 1 });
    const [processor] = workerProcessors;
    await processor({ id: 'bad', name: 'metric', data: { name: 'LCP' } });
    await batcher.flush();

    expect(writeManyMock).not.toHaveBeenCalled();
  });
});
