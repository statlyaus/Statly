// Server-side room store utility (not a Server Action)

import { redisClient } from '@/lib/redis';
import { logger } from '@/lib/logger';

export type RoomStatus = 'waiting' | 'active' | 'paused' | 'completed';

export interface DraftRoomState {
  id: string;
  currentPick: number;
  timeRemaining: number;
  lastActivity: string; // ISO
  status: RoomStatus;
  maxParticipants: number;
  timePerPick: number;
}

export interface AddParticipantResult {
  accepted: boolean;
  count: number;
}

const DEFAULT_MAX_PARTICIPANTS = 64;
const DEFAULT_PARTICIPANT_STALE_MS = 15 * 60 * 1000;

const MEM_STORE = {
  rooms: new Map<string, DraftRoomState>(),
  participants: new Map<string, Map<string, number>>(), // draftId -> participantId -> lastSeenMs
  participantData: new Map<string, Map<string, string>>(), // draftId -> participantId -> JSON payload
  readyMaps: new Map<string, Record<string, boolean>>(), // draftId -> memberId -> ready state
};

function makeDefaults(draftId: string): DraftRoomState {
  return {
    id: draftId,
    currentPick: 1,
    timeRemaining: 120,
    lastActivity: new Date().toISOString(),
    status: 'waiting',
    maxParticipants: DEFAULT_MAX_PARTICIPANTS,
    timePerPick: 120,
  };
}

function prefix() {
  return process.env.REDIS_ROOM_PREFIX || 'draftroom';
}

function roomKey(draftId: string) {
  return `${prefix()}:${draftId}:state`;
}

function participantsKey(draftId: string) {
  return `${prefix()}:${draftId}:participants`;
}

function roomsSetKey() {
  return `${prefix()}s:all`;
}

export class DraftRoomStore {
  private getTTL(): number {
    const hours = Number(process.env.DRAFT_ROOM_TTL_HOURS || 24);
    const validHours = Math.min(168, Math.max(1, Math.floor(hours))); // Cap at 1 week
    return validHours * 60 * 60; // seconds
  }

  private getParticipantStaleMs(): number {
    const raw = Number(process.env.DRAFT_ROOM_PARTICIPANT_STALE_MS || DEFAULT_PARTICIPANT_STALE_MS);
    if (!Number.isFinite(raw)) return DEFAULT_PARTICIPANT_STALE_MS;
    return Math.min(24 * 60 * 60 * 1000, Math.max(30_000, Math.floor(raw)));
  }

  private pruneInMemoryParticipants(draftId: string, now: number): Map<string, number> {
    const map = MEM_STORE.participants.get(draftId) || new Map<string, number>();
    const cutoff = now - this.getParticipantStaleMs();
    const dataMap = MEM_STORE.participantData.get(draftId);
    for (const [id, lastSeen] of map.entries()) {
      if (lastSeen < cutoff) {
        map.delete(id);
        dataMap?.delete(id);
      }
    }
    return map;
  }

  private partDataKey(draftId: string) {
    return `${prefix()}:${draftId}:participants:data`;
  }

  private readyKey(draftId: string) {
    return `${prefix()}:${draftId}:ready`;
  }

  async getRoom(draftId: string): Promise<DraftRoomState | null> {
    const client = redisClient.getClient();
    if (client) {
      const raw = await client.get(roomKey(draftId));
      if (!raw) return null;
      try {
        return JSON.parse(raw) as DraftRoomState;
      } catch (err) {
        logger.warn('Failed to parse DraftRoomState from Redis', {
          key: roomKey(draftId),
          error: err instanceof Error ? err.message : String(err),
          raw,
        });
        return null;
      }
    }
    return MEM_STORE.rooms.get(draftId) || null;
  }

  async saveRoom(state: DraftRoomState): Promise<void> {
    const client = redisClient.getClient();
    if (client) {
      await client.set(roomKey(state.id), JSON.stringify(state), 'EX', this.getTTL());
      await client.sadd(roomsSetKey(), state.id);
      return;
    }
    MEM_STORE.rooms.set(state.id, state);
  }

  async deleteRoom(draftId: string): Promise<void> {
    const client = redisClient.getClient();
    if (client) {
      await client.del(roomKey(draftId));
      await client.del(participantsKey(draftId));
      await client.del(this.partDataKey(draftId));
      await client.del(this.readyKey(draftId));
      await client.srem(roomsSetKey(), draftId);
      return;
    }
    MEM_STORE.rooms.delete(draftId);
    MEM_STORE.participants.delete(draftId);
    MEM_STORE.participantData.delete(draftId);
    MEM_STORE.readyMaps.delete(draftId);
  }

  async initRoomIfMissing(draftId: string): Promise<DraftRoomState> {
    const existing = await this.getRoom(draftId);
    if (existing) return existing;
    const defaults = makeDefaults(draftId);
    await this.saveRoom(defaults);
    return defaults;
  }

  async addParticipant(draftId: string, participantId: string): Promise<number> {
    const now = Date.now();
    const cutoff = now - this.getParticipantStaleMs();
    const client = redisClient.getClient();
    if (client) {
      const payload = JSON.stringify({
        participantId,
        joinedAt: new Date(now).toISOString(),
      });
      const count = await client.eval(
        `
local participantsKey = KEYS[1]
local participantDataKey = KEYS[2]
local participantId = ARGV[1]
local now = tonumber(ARGV[2])
local cutoff = tonumber(ARGV[3])
local ttlSeconds = tonumber(ARGV[4])
local payload = ARGV[5]

if redis.call('TYPE', participantsKey).ok == 'set' then
  redis.call('DEL', participantsKey)
end

local stale = redis.call('ZRANGEBYSCORE', participantsKey, '-inf', cutoff)
if #stale > 0 then
  redis.call('ZREMRANGEBYSCORE', participantsKey, '-inf', cutoff)
  redis.call('HDEL', participantDataKey, unpack(stale))
end

redis.call('ZADD', participantsKey, now, participantId)
redis.call('HSET', participantDataKey, participantId, payload)
redis.call('EXPIRE', participantsKey, ttlSeconds)
redis.call('EXPIRE', participantDataKey, ttlSeconds)
return redis.call('ZCARD', participantsKey)
        `,
        2,
        participantsKey(draftId),
        this.partDataKey(draftId),
        participantId,
        String(now),
        String(cutoff),
        String(this.getTTL()),
        payload
      );
      return Number(count) || 0;
    }
    const map = this.pruneInMemoryParticipants(draftId, now);
    map.set(participantId, now);
    MEM_STORE.participants.set(draftId, map);
    return map.size;
  }

  async addParticipantIfUnderLimit(
    draftId: string,
    participantId: string,
    maxParticipants: number
  ): Promise<AddParticipantResult> {
    const limit = Math.max(0, Math.floor(maxParticipants));
    const client = redisClient.getClient();

    if (limit <= 0) {
      return { accepted: false, count: await this.getParticipantCount(draftId) };
    }

    const now = Date.now();
    const cutoff = now - this.getParticipantStaleMs();
    const payload = JSON.stringify({
      participantId,
      joinedAt: new Date(now).toISOString(),
    });

    if (client) {
      const result = await client.eval(
        `
local participantsKey = KEYS[1]
local participantDataKey = KEYS[2]
local participantId = ARGV[1]
local maxParticipants = tonumber(ARGV[2])
local ttlSeconds = tonumber(ARGV[3])
local payload = ARGV[4]
local now = tonumber(ARGV[5])
local cutoff = tonumber(ARGV[6])

if redis.call('TYPE', participantsKey).ok == 'set' then
  redis.call('DEL', participantsKey)
end

local stale = redis.call('ZRANGEBYSCORE', participantsKey, '-inf', cutoff)
if #stale > 0 then
  redis.call('ZREMRANGEBYSCORE', participantsKey, '-inf', cutoff)
  redis.call('HDEL', participantDataKey, unpack(stale))
end

if redis.call('ZSCORE', participantsKey, participantId) then
  redis.call('ZADD', participantsKey, now, participantId)
  redis.call('HSET', participantDataKey, participantId, payload)
  redis.call('EXPIRE', participantsKey, ttlSeconds)
  redis.call('EXPIRE', participantDataKey, ttlSeconds)
  return {1, redis.call('ZCARD', participantsKey)}
end

local participantCount = redis.call('ZCARD', participantsKey)
if participantCount >= maxParticipants then
  return {0, participantCount}
end

redis.call('ZADD', participantsKey, now, participantId)
redis.call('HSET', participantDataKey, participantId, payload)
redis.call('EXPIRE', participantsKey, ttlSeconds)
redis.call('EXPIRE', participantDataKey, ttlSeconds)

return {1, participantCount + 1}
        `,
        2,
        participantsKey(draftId),
        this.partDataKey(draftId),
        participantId,
        String(limit),
        String(this.getTTL()),
        payload,
        String(now),
        String(cutoff)
      );
      const [accepted, count] = Array.isArray(result) ? result : [0, 0];

      return {
        accepted: accepted === 1 || accepted === '1',
        count: Number(count) || 0,
      };
    }

    const map = this.pruneInMemoryParticipants(draftId, now);
    const draftMap = MEM_STORE.participantData.get(draftId) || new Map<string, string>();

    if (map.has(participantId)) {
      map.set(participantId, now);
      draftMap.set(participantId, payload);
      MEM_STORE.participants.set(draftId, map);
      MEM_STORE.participantData.set(draftId, draftMap);
      return { accepted: true, count: map.size };
    }

    if (map.size >= limit) {
      return { accepted: false, count: map.size };
    }

    map.set(participantId, now);
    draftMap.set(participantId, payload);
    MEM_STORE.participants.set(draftId, map);
    MEM_STORE.participantData.set(draftId, draftMap);

    return { accepted: true, count: map.size };
  }

  async removeParticipant(draftId: string, participantId: string): Promise<number> {
    const client = redisClient.getClient();
    if (client) {
      const count = await client.eval(
        `
local participantsKey = KEYS[1]
local participantDataKey = KEYS[2]
local participantId = ARGV[1]
local cutoff = tonumber(ARGV[2])

if redis.call('TYPE', participantsKey).ok == 'set' then
  redis.call('SREM', participantsKey, participantId)
  redis.call('HDEL', participantDataKey, participantId)
  return redis.call('SCARD', participantsKey)
end

local stale = redis.call('ZRANGEBYSCORE', participantsKey, '-inf', cutoff)
if #stale > 0 then
  redis.call('ZREMRANGEBYSCORE', participantsKey, '-inf', cutoff)
  redis.call('HDEL', participantDataKey, unpack(stale))
end

redis.call('ZREM', participantsKey, participantId)
redis.call('HDEL', participantDataKey, participantId)
return redis.call('ZCARD', participantsKey)
        `,
        2,
        participantsKey(draftId),
        this.partDataKey(draftId),
        participantId,
        String(Date.now() - this.getParticipantStaleMs())
      );
      return Number(count) || 0;
    }
    const map = this.pruneInMemoryParticipants(draftId, Date.now());
    map.delete(participantId);
    MEM_STORE.participants.set(draftId, map);
    MEM_STORE.participantData.get(draftId)?.delete(participantId);
    return map.size;
  }

  async setParticipantData(
    draftId: string,
    participantId: string,
    data: Record<string, unknown>
  ): Promise<void> {
    const client = redisClient.getClient();
    const payload = JSON.stringify({ ...data, participantId });
    if (client) {
      await client.hset(this.partDataKey(draftId), participantId, payload);
      return;
    }
    // In-memory fallback: store in participant data map
    const draftMap = MEM_STORE.participantData.get(draftId) || new Map<string, string>();
    draftMap.set(participantId, payload);
    MEM_STORE.participantData.set(draftId, draftMap);
  }

  async getParticipantsData(draftId: string): Promise<Record<string, unknown>> {
    const client = redisClient.getClient();
    if (client) {
      const hash = await client.hgetall(this.partDataKey(draftId));
      const result: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(hash)) {
        try {
          result[k] = JSON.parse(v);
        } catch (err) {
          result[k] = { __raw: v, _parseError: err instanceof Error ? err.message : String(err) };
          logger.warn('Malformed participant data JSON', { draftId, participantKey: k });
        }
      }
      return result;
    }
    const map = MEM_STORE.participantData.get(draftId);
    const result: Record<string, unknown> = {};
    if (map) {
      for (const [k, v] of map.entries()) {
        try {
          result[k] = JSON.parse(v);
        } catch (err) {
          result[k] = { __raw: v, _parseError: err instanceof Error ? err.message : String(err) };
        }
      }
    }
    return result;
  }

  async getParticipantCount(draftId: string): Promise<number> {
    const client = redisClient.getClient();
    if (client) {
      const count = await client.eval(
        `
local participantsKey = KEYS[1]
local participantDataKey = KEYS[2]
local cutoff = tonumber(ARGV[1])

if redis.call('TYPE', participantsKey).ok == 'set' then
  return redis.call('SCARD', participantsKey)
end

local stale = redis.call('ZRANGEBYSCORE', participantsKey, '-inf', cutoff)
if #stale > 0 then
  redis.call('ZREMRANGEBYSCORE', participantsKey, '-inf', cutoff)
  redis.call('HDEL', participantDataKey, unpack(stale))
end

return redis.call('ZCARD', participantsKey)
        `,
        2,
        participantsKey(draftId),
        this.partDataKey(draftId),
        String(Date.now() - this.getParticipantStaleMs())
      );
      return Number(count) || 0;
    }
    const map = this.pruneInMemoryParticipants(draftId, Date.now());
    return map.size;
  }

  async getRoomsCount(): Promise<number> {
    const client = redisClient.getClient();
    if (client) {
      const ids = await client.smembers(roomsSetKey());
      if (ids.length === 0) return 0;
      const values = await client.mget(...ids.map((id) => roomKey(id)));
      const expired: string[] = [];
      let activeCount = 0;
      for (let i = 0; i < ids.length; i += 1) {
        if (values[i] !== null && values[i] !== undefined) {
          activeCount += 1;
        } else {
          expired.push(ids[i]!);
        }
      }
      if (expired.length > 0) {
        await client.srem(roomsSetKey(), ...expired);
      }
      return activeCount;
    }
    return MEM_STORE.rooms.size;
  }

  // Lobby readiness persistence using dedicated in-memory map instead of reserved key
  async setReady(draftId: string, memberId: string, ready: boolean): Promise<void> {
    const client = redisClient.getClient();
    if (client) {
      if (ready) {
        await client.hset(this.readyKey(draftId), memberId, '1');
      } else {
        // store explicit 0 to reflect not ready; could also hdel to shrink
        await client.hset(this.readyKey(draftId), memberId, '0');
      }
      await client.expire(this.readyKey(draftId), this.getTTL());
      return;
    }

    // In-memory fallback: use dedicated ready map instead of reserved participant data key
    this.ensureReadyMap(draftId);
    const readyMap = MEM_STORE.readyMaps.get(draftId)!;
    readyMap[memberId] = !!ready;
  }

  async getReadyMap(draftId: string): Promise<Record<string, boolean>> {
    const client = redisClient.getClient();
    if (client) {
      const hash = await client.hgetall(this.readyKey(draftId));
      const out: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(hash)) {
        out[k] = v === '1' || v === 'true';
      }
      return out;
    }

    // In-memory fallback: return dedicated ready map
    this.ensureReadyMap(draftId);
    return MEM_STORE.readyMaps.get(draftId) || {};
  }

  // Helper to ensure ready map exists in memory
  private ensureReadyMap(draftId: string): void {
    if (!MEM_STORE.readyMaps.has(draftId)) {
      MEM_STORE.readyMaps.set(draftId, {});
    }
  }
}

export const draftRoomStore = new DraftRoomStore();
