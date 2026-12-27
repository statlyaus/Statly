import type { LeagueTradeOutboxEvent } from '@prisma/client';
import type { Server as SocketIOServer } from 'socket.io';

import { publishLeagueSocialRealtimeEvent } from '@/server/leagues/social/socialSocket';
import { flushOutboxBatch } from '@/server/outbox/outboxPublisher';
import type { SocialRealtimeEnvelope } from '@/types/social';

/** Socket event every trade outbox row becomes; the payload says which thread changed. */
export const TRADE_REALTIME_EVENT = 'trade:update';

export interface TradeRealtimePayload {
  threadId: string;
  offerId: string | null;
  /** The outbox row's type, e.g. `trade:proposed` or `trade:accepted`. */
  eventType: string;
  status: string | null;
}

/**
 * Delivers pending `LeagueTradeOutboxEvent` rows to league members as `trade:update` events.
 *
 * `tradeService` writes a row in the same transaction as every trade event, so the row is the
 * persisted fact and this publisher only announces it. Delivery reuses the league season's social
 * room (joined with `social:join`), its membership re-check and its cross-instance pub/sub.
 */
export async function flushTradeOutboxBatch(io: SocketIOServer, batchSize = 50): Promise<number> {
  return flushOutboxBatch({
    table: 'leagueTradeOutboxEvent',
    batchSize,
    failureMessage: 'Failed to publish league trade event',
    publish: async (event) => {
      await publishLeagueSocialRealtimeEvent(io, buildTradeRealtimeEnvelope(event));
    },
  });
}

export function buildTradeRealtimeEnvelope(event: LeagueTradeOutboxEvent): SocialRealtimeEnvelope {
  const stored = parseStoredPayload(event.payloadJson);
  const payload: TradeRealtimePayload = {
    threadId: event.threadId,
    offerId: event.offerId,
    eventType: event.eventType,
    status: typeof stored.status === 'string' ? stored.status : null,
  };
  return {
    id: event.id,
    sequence: event.sequence,
    leagueId: event.leagueId,
    seasonId: event.seasonId,
    channel: 'activity',
    event: TRADE_REALTIME_EVENT,
    payload: { ...payload },
    occurredAt: event.createdAt.toISOString(),
  };
}

function parseStoredPayload(value: unknown): { status?: unknown } {
  return value && typeof value === 'object' ? (value as { status?: unknown }) : {};
}
