import { afterEach, describe, expect, it, vi } from 'vitest';

import * as redis from '@/lib/redis';
import { draftRoomStore } from '@/server/roomStore';

describe('DraftRoomStore key prefix', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('keys room state and participants under REDIS_ROOM_PREFIX', async () => {
    vi.stubEnv('REDIS_ROOM_PREFIX', 'stage');
    const client = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue('OK'),
      sadd: vi.fn().mockResolvedValue(1),
      eval: vi.fn().mockResolvedValue([1, 1]),
    };
    vi.spyOn(redis.redisClient, 'getClient').mockReturnValue(client as never);

    await draftRoomStore.initRoomIfMissing('draft-1');
    await draftRoomStore.addParticipantIfUnderLimit('draft-1', 'socket-1', 64);

    expect(client.set).toHaveBeenCalledWith(
      'stage:draft-1:state',
      expect.any(String),
      'EX',
      expect.any(Number)
    );
    expect(client.sadd).toHaveBeenCalledWith('stages:all', 'draft-1');
    expect(client.eval).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'stage:draft-1:participants',
      'socket-1',
      '64',
      expect.any(String),
      expect.any(String),
      expect.any(String)
    );
  });
});
