import { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from '@/lib/logger';
import {
  createTransientRedisErrorLogger,
  isTransientRedisSocketError,
  ScalableRedisConnection,
} from '@/server/realtime/scalableConnection';

const REDIS_ENV_KEYS = [
  'REDIS_URL',
  'REDIS_HOST',
  'REDIS_PORT',
  'REDIS_USERNAME',
  'REDIS_PASSWORD',
  'REDIS_DB',
  'REDIS_CLUSTER_NODES',
] as const;

describe('ScalableRedisConnection.buildScalableRedisConfig', () => {
  const savedEnv: Partial<Record<(typeof REDIS_ENV_KEYS)[number], string | undefined>> = {};

  beforeEach(() => {
    for (const key of REDIS_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of REDIS_ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('parses redis:// REDIS_URL with credentials, port, and db', () => {
    const testUser = 'draft-test-user';
    const testPass = ['fixture', 'pass', 'at@sign'].join('-');
    process.env.REDIS_URL = `redis://${testUser}:${encodeURIComponent(testPass)}@redis.internal:6380/2`;

    const config = ScalableRedisConnection.buildScalableRedisConfig();

    expect(config.standalone).toEqual({
      host: 'redis.internal',
      port: 6380,
      username: testUser,
      password: testPass,
      db: 2,
    });
  });

  it('enables tls for rediss:// REDIS_URL', () => {
    const testPass = ['fixture', 'tls', 'pass'].join('-');
    process.env.REDIS_URL = `rediss://:${encodeURIComponent(testPass)}@managed-redis.example.com:6379`;

    const config = ScalableRedisConnection.buildScalableRedisConfig();

    expect(config.standalone).toEqual({
      host: 'managed-redis.example.com',
      port: 6379,
      username: undefined,
      password: testPass,
      db: undefined,
      tls: {},
    });
  });

  it('lets explicit REDIS_HOST/REDIS_PORT override REDIS_URL', () => {
    process.env.REDIS_URL = 'redis://url-host:6380/1';
    process.env.REDIS_HOST = 'override-host';
    process.env.REDIS_PORT = '6390';

    const config = ScalableRedisConnection.buildScalableRedisConfig();

    expect(config.standalone?.host).toBe('override-host');
    expect(config.standalone?.port).toBe(6390);
    expect(config.standalone?.db).toBe(1);
  });
});

describe('Redis transient socket error handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies ECONNRESET, EPIPE, and ETIMEDOUT as transient', () => {
    const withCode = Object.assign(new Error('socket dropped'), { code: 'ECONNRESET' });
    const withMessage = new Error('connect ETIMEDOUT');
    const authError = new Error('NOAUTH Authentication required');
    const refused = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });

    expect(isTransientRedisSocketError(withCode)).toBe(true);
    expect(isTransientRedisSocketError(withMessage)).toBe(true);
    expect(isTransientRedisSocketError(authError)).toBe(false);
    expect(isTransientRedisSocketError(refused)).toBe(false);
  });

  it('logs transient errors as warn until threshold, escalates with the Error, and resets on ready', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const reporter = createTransientRedisErrorLogger(3);
    const resetErr = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });

    reporter.logError('Redis client error (role=worker)', resetErr);
    reporter.logError('Redis client error (role=worker)', resetErr);
    expect(warnSpy).toHaveBeenCalledTimes(2);
    expect(errorSpy).not.toHaveBeenCalled();

    reporter.logError('Redis client error (role=worker)', resetErr);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Redis client error (role=worker)', resetErr, {
      code: 'ECONNRESET',
      consecutiveTransientErrors: 3,
    });

    reporter.reset();
    reporter.logError('Redis client error (role=worker)', resetErr);
    expect(warnSpy).toHaveBeenCalledTimes(3);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('logs non-transient errors immediately as error with the Error instance', () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const reporter = createTransientRedisErrorLogger(3);
    const oomErr = new Error('OOM command not allowed');

    reporter.logError('Redis client error (role=worker)', oomErr, { workerId: 'w-1' });
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith('Redis client error (role=worker)', oomErr, {
      workerId: 'w-1',
    });
  });
});

describe('Redis health check', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('REDIS_HEALTH_CHECK_INTERVAL', '');
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await ScalableRedisConnection.shutdownInstance();
    vi.restoreAllMocks();
  });

  it('pings every 30 seconds, warns on the first failure, then logs errors until a ping answers', async () => {
    vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    vi.spyOn(Redis.prototype, 'quit').mockResolvedValue('OK');
    const down = new Error('Command timed out');
    const ping = vi.spyOn(Redis.prototype, 'ping').mockRejectedValue(down);
    const failures = (spy: typeof warnSpy | typeof errorSpy) =>
      spy.mock.calls.filter(([message]) => message === 'Redis health check failed');

    ScalableRedisConnection.getInstance().getPublisherClient();
    await vi.advanceTimersByTimeAsync(0);
    expect(ping).toHaveBeenCalledTimes(1);
    expect(failures(warnSpy)).toEqual([
      ['Redis health check failed', { consecutiveFailures: 1, error: 'Command timed out' }],
    ]);
    expect(failures(errorSpy)).toEqual([]);

    await vi.advanceTimersByTimeAsync(29_999);
    expect(ping).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    ping.mockRejectedValueOnce('closed');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(failures(warnSpy)).toHaveLength(1);
    expect(failures(errorSpy)).toEqual([
      ['Redis health check failed', down, { consecutiveFailures: 2 }],
      ['Redis health check failed', 'closed', { consecutiveFailures: 3, error: 'Unknown error' }],
    ]);

    ping.mockResolvedValueOnce('PONG');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ping).toHaveBeenCalledTimes(5);
    expect(failures(warnSpy).at(-1)).toEqual([
      'Redis health check failed',
      { consecutiveFailures: 1, error: 'Command timed out' },
    ]);
    expect(failures(errorSpy)).toHaveLength(2);
  });

  it('falls back to 30 seconds when the interval is set to nothing', async () => {
    vi.stubEnv('REDIS_HEALTH_CHECK_INTERVAL', '0s');
    vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    vi.spyOn(Redis.prototype, 'quit').mockResolvedValue('OK');
    const ping = vi.spyOn(Redis.prototype, 'ping').mockResolvedValue('PONG');

    ScalableRedisConnection.getInstance().getPublisherClient();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(ping).toHaveBeenCalledTimes(2);
  });
});
