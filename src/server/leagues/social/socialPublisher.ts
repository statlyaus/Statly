import type { SocialOutboxEvent } from '@prisma/client';
import type { Server as SocketIOServer } from 'socket.io';

import { flushOutboxBatch } from '@/server/outbox/outboxPublisher';
import type { SocialRealtimeEnvelope } from '@/types/social';

import { publishLeagueSocialRealtimeEvent } from './socialSocket';

const SOCIAL_REALTIME_EVENTS = new Set<SocialRealtimeEnvelope['event']>([
  'social:message',
  'social:activity',
  'social:post',
  'social:reply',
  'social:moderation',
  'social:reaction',
  'social:read-state',
  'social:season-started',
]);

export async function flushSocialOutboxBatch(io: SocketIOServer, batchSize = 50): Promise<number> {
  return flushOutboxBatch({
    table: 'socialOutboxEvent',
    batchSize,
    failureMessage: 'Failed to publish league social event',
    publish: async (event) => {
      await publishLeagueSocialRealtimeEvent(io, buildEnvelope(event));
    },
  });
}

function buildEnvelope(event: SocialOutboxEvent): SocialRealtimeEnvelope {
  if (!SOCIAL_REALTIME_EVENTS.has(event.eventType as SocialRealtimeEnvelope['event'])) {
    throw new Error('Invalid league social realtime event type');
  }

  return {
    id: event.id,
    sequence: event.sequence,
    leagueId: event.leagueId,
    seasonId: event.seasonId,
    conversationId: event.conversationId,
    channel: event.channel === 'CHAT' ? 'chat' : event.channel === 'BOARD' ? 'board' : 'activity',
    event: event.eventType as SocialRealtimeEnvelope['event'],
    payload: parseStoredPayload(event.payloadJson),
    occurredAt: event.createdAt.toISOString(),
  };
}

function parseStoredPayload(parsed: unknown): SocialRealtimeEnvelope['payload'] {
  if (
    parsed &&
    typeof parsed === 'object' &&
    'payload' in parsed &&
    'event' in parsed &&
    'channel' in parsed &&
    'sequence' in parsed
  ) {
    const legacyPayload = (parsed as { payload?: unknown }).payload;
    if (legacyPayload !== null && legacyPayload !== undefined) {
      return legacyPayload as SocialRealtimeEnvelope['payload'];
    }
  }
  if (parsed === null || parsed === undefined) {
    throw new Error('Invalid league social realtime payload');
  }
  return parsed as SocialRealtimeEnvelope['payload'];
}
