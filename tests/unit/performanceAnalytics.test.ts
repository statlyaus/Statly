import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const redisSetMock = vi.hoisted(() => vi.fn());
const countRateLimitHitMock = vi.hoisted(() => vi.fn());
const loggerInfoMock = vi.hoisted(() => vi.fn());

vi.mock('@/server/realtime/scalableConnection', () => ({
  getPublisherClient: () => ({
    set: redisSetMock,
  }),
}));
vi.mock('@/lib/redis', () => ({ redisClient: { getClient: () => null } }));
vi.mock('@/lib/rateLimit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rateLimit')>()),
  countRateLimitHit: countRateLimitHitMock,
}));
vi.mock('@/lib/logger', () => ({
  logger: {
    info: loggerInfoMock,
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { POST } from '@/app/api/analytics/performance/route';
import { isWebVitalMetricName } from '@/lib/performance';

function metricRequest(name: 'FCP' | 'TTFB', suffix: string) {
  return new NextRequest('http://localhost:3000/api/analytics/performance', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
      'x-forwarded-for': '203.0.113.7',
    },
    body: JSON.stringify({
      name,
      value: 123.4,
      rating: 'good',
      delta: 123.4,
      id: `v5-${suffix}`,
      navigationType: 'navigate',
      sessionId: `session-${suffix}`,
      timestamp: Date.now(),
      url: 'http://localhost:3000/dashboard?private=value',
    }),
  });
}

describe('performance analytics contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6379');
    redisSetMock.mockResolvedValue('OK');
    countRateLimitHitMock.mockResolvedValue({ count: 1, resetAt: Date.now() + 60_000 });
  });

  it.each(['FCP', 'TTFB'] as const)(
    'logs sanitized %s metrics and answers 204 without enqueuing to Redis',
    async (name) => {
      const suffix = `${name.toLowerCase()}-${Date.now()}`;
      const response = await POST(metricRequest(name, suffix));

      expect(response.status).toBe(204);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(loggerInfoMock).toHaveBeenCalledWith(
        'Performance metric received',
        expect.objectContaining({
          metric: name,
          url: 'http://localhost:3000/dashboard',
        })
      );
      const expectedRateLimitHash = crypto
        .createHash('sha256')
        .update('203.0.113.7')
        .digest('hex')
        .slice(0, 16);
      expect(countRateLimitHitMock).toHaveBeenCalledWith({
        key: `rate-limit:web-vitals:${expectedRateLimitHash}`,
        windowSeconds: 60,
        whenRedisUnavailable: 'memory',
      });
    }
  );

  it('keys the limit by trusted IP, so a new client-written sessionId buys no new budget', async () => {
    await POST(metricRequest('FCP', `a-${Date.now()}`));
    await POST(metricRequest('FCP', `b-${Date.now()}`));

    const [first, second] = countRateLimitHitMock.mock.calls.map(([options]) => options.key);
    expect(first).toBe(second);
  });

  it('returns 429 once a client spends its 60 per minute', async () => {
    countRateLimitHitMock.mockResolvedValueOnce({ count: 61, resetAt: Date.now() + 30_000 });

    const response = await POST(metricRequest('FCP', `limited-${Date.now()}`));

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({ success: false, error: 'Too Many Requests' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(redisSetMock).not.toHaveBeenCalled();
  });

  it('still accepts the 60th metric in a window', async () => {
    countRateLimitHitMock.mockResolvedValueOnce({ count: 60, resetAt: Date.now() + 30_000 });

    const response = await POST(metricRequest('TTFB', `edge-${Date.now()}`));

    expect(response.status).toBe(204);
    expect(loggerInfoMock).toHaveBeenCalledOnce();
  });

  it('returns 400 for an invalid metric', async () => {
    const response = await POST(
      new NextRequest('http://localhost:3000/api/analytics/performance', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ name: 'custom_fetch', value: 12 }),
      })
    );

    expect(response.status).toBe(400);
    expect(loggerInfoMock).not.toHaveBeenCalled();
  });

  it('ignores duplicate (sessionId, id) beacons with 202', async () => {
    const suffix = `dup-${Date.now()}`;

    const first = await POST(metricRequest('FCP', suffix));
    const second = await POST(metricRequest('FCP', suffix));

    expect(first.status).toBe(204);
    expect(second.status).toBe(202);
  });

  it('logs the metric and answers 204 when Redis is not configured', async () => {
    vi.stubEnv('REDIS_URL', '');
    vi.stubEnv('REDIS_HOST', '');
    vi.stubEnv('REDIS_CLUSTER_NODES', '');

    const response = await POST(metricRequest('FCP', `no-redis-${Date.now()}`));

    expect(response.status).toBe(204);
    expect(redisSetMock).not.toHaveBeenCalled();
    expect(loggerInfoMock).toHaveBeenCalledOnce();
  });

  it('distinguishes Web Vitals from custom application timings', () => {
    expect(isWebVitalMetricName('INP')).toBe(true);
    // FID was replaced by INP; the client no longer collects it.
    expect(isWebVitalMetricName('FID')).toBe(false);
    expect(isWebVitalMetricName('custom_fetch_user_leagues')).toBe(false);
    expect(isWebVitalMetricName('player_image_load_error')).toBe(false);
  });
});
