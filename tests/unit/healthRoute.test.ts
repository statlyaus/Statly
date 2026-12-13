import v8 from 'node:v8';
import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  firestoreGet: vi.fn(),
  firebaseAdminDisabled: false,
  checkRelationalDatabase: vi.fn(),
  metricsHealthCheck: vi.fn(),
  collectAllMetrics: vi.fn(),
}));

const firebaseAdmin = vi.hoisted(() => () => ({
  adminDb: {
    collection: () => ({ doc: () => ({ get: mocks.firestoreGet }) }),
  },
  firebaseAdminIsDisabled: () => mocks.firebaseAdminDisabled,
}));
vi.mock('@/lib/firebaseAdmin', firebaseAdmin);
vi.mock('../../src/lib/firebaseAdmin', firebaseAdmin);

const redis = vi.hoisted(() => () => ({
  redisClient: {
    isConnected: () => true,
    ping: vi.fn().mockResolvedValue('PONG'),
    set: vi.fn().mockResolvedValue('OK'),
    get: vi.fn().mockResolvedValue('test'),
    del: vi.fn().mockResolvedValue(1),
  },
}));
vi.mock('@/lib/redis', redis);
vi.mock('../../src/lib/redis', redis);

const metrics = vi.hoisted(() => () => ({
  metricsCollector: {
    healthCheck: mocks.metricsHealthCheck,
    collectAllMetrics: mocks.collectAllMetrics,
  },
}));
vi.mock('@/lib/metrics', metrics);
vi.mock('../../src/lib/metrics', metrics);

const relational = vi.hoisted(() => () => ({
  checkRelationalDatabase: mocks.checkRelationalDatabase,
}));
vi.mock('@/server/health/relationalDatabaseHealth', relational);
vi.mock('../../src/server/health/relationalDatabaseHealth', relational);

const tracing = vi.hoisted(() => () => ({
  withRequestTracing: () => ({
    complete: vi.fn(),
    error: vi.fn(),
    getTraceHeaders: () => ({}),
  }),
}));
vi.mock('@/lib/requestTracing', tracing);
vi.mock('../../src/lib/requestTracing', tracing);

const request = () => new Request('https://statly.test/api/health') as NextRequest;

const HEALTHY_MEMORY: NodeJS.MemoryUsage = {
  rss: 120 * 1024 * 1024,
  heapTotal: 200 * 1024 * 1024,
  heapUsed: 50 * 1024 * 1024,
  external: 10 * 1024 * 1024,
  arrayBuffers: 0,
};

describe('health route', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.spyOn(process, 'memoryUsage').mockReturnValue(HEALTHY_MEMORY);
    vi.spyOn(v8, 'getHeapStatistics').mockReturnValue({
      ...v8.getHeapStatistics(),
      heap_size_limit: 200 * 1024 * 1024,
    });
    mocks.firestoreGet.mockResolvedValue({ exists: true });
    mocks.firebaseAdminDisabled = false;
    mocks.checkRelationalDatabase.mockResolvedValue({
      status: 'unhealthy',
      responseTime: 3,
      error: 'connect ECONNREFUSED 10.0.0.5:5432',
      lastChecked: new Date().toISOString(),
    });
    mocks.metricsHealthCheck.mockResolvedValue({ status: 'healthy' });
    mocks.collectAllMetrics.mockResolvedValue({ requests: { total: 42 } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns only per-service status to anonymous callers', async () => {
    const { GET } = await import('../../src/app/api/health/route');
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.data).toEqual({
      status: 'unhealthy',
      timestamp: expect.any(String),
      services: {
        database: 'unhealthy',
        relationalDatabase: 'unhealthy',
        firestoreProjection: 'healthy',
        memory: expect.any(String),
        redis: 'healthy',
        metrics: 'healthy',
      },
    });
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
    expect(mocks.collectAllMetrics).not.toHaveBeenCalled();
  });

  it('reuses one round of checks for repeated calls', async () => {
    const { GET } = await import('../../src/app/api/health/route');
    await GET(request());
    await GET(request());

    expect(mocks.checkRelationalDatabase).toHaveBeenCalledTimes(1);
    expect(mocks.firestoreGet).toHaveBeenCalledTimes(1);
  });

  it('skips the Firestore ping and reports healthy when Firebase Admin is disabled', async () => {
    mocks.firebaseAdminDisabled = true;
    mocks.checkRelationalDatabase.mockResolvedValue({
      status: 'healthy',
      responseTime: 2,
      lastChecked: new Date().toISOString(),
    });

    const { GET } = await import('../../src/app/api/health/route');
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.status).toBe('healthy');
    expect(body.data.services.firestoreProjection).toBe('healthy');
    expect(mocks.firestoreGet).not.toHaveBeenCalled();
  });

  it('reports degraded when heap utilization is elevated', async () => {
    mocks.firebaseAdminDisabled = true;
    mocks.checkRelationalDatabase.mockResolvedValue({
      status: 'healthy',
      responseTime: 2,
      lastChecked: new Date().toISOString(),
    });
    vi.spyOn(process, 'memoryUsage').mockReturnValue({
      ...HEALTHY_MEMORY,
      heapUsed: 160 * 1024 * 1024,
    });

    const { GET } = await import('../../src/app/api/health/route');
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.status).toBe('degraded');
    expect(body.data.services.memory).toBe('degraded');
  });

  it('reports healthy when V8 heapTotal is tight but heapUsed is well below heap_size_limit', async () => {
    mocks.firebaseAdminDisabled = true;
    mocks.checkRelationalDatabase.mockResolvedValue({
      status: 'healthy',
      responseTime: 2,
      lastChecked: new Date().toISOString(),
    });
    vi.spyOn(process, 'memoryUsage').mockReturnValue({
      ...HEALTHY_MEMORY,
      heapTotal: 56 * 1024 * 1024,
      heapUsed: 52 * 1024 * 1024,
    });
    vi.spyOn(v8, 'getHeapStatistics').mockReturnValue({
      ...v8.getHeapStatistics(),
      heap_size_limit: 512 * 1024 * 1024,
    });

    const { GET } = await import('../../src/app/api/health/route');
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.status).toBe('healthy');
    expect(body.data.services.memory).toBe('healthy');
  });
});
