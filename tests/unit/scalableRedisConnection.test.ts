import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ScalableRedisConnection } from '@/server/realtime/scalableConnection';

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
