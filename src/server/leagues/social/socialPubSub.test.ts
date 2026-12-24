import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialRealtimeEnvelope } from '@/types/social';

const mocks = vi.hoisted(() => ({
  onMessage: null as null | ((pattern: string, channel: string, message: string) => void),
  publish: vi.fn(),
}));

vi.mock('@/lib/redisConfig', () => ({ shouldDisableRedisClients: () => false }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock('@/server/realtime/scalableConnection', () => ({
  getPublisherClient: () => ({ publish: mocks.publish }),
  getSubscriberClient: () => ({
    psubscribe: vi.fn(),
    on: (_event: string, handler: typeof mocks.onMessage) => {
      mocks.onMessage = handler;
    },
  }),
}));

import { socialPubSub } from './socialPubSub';

describe('league social pubsub', () => {
  beforeEach(() => vi.clearAllMocks());

  it('carries the new season signal to the other Socket.IO instances', async () => {
    const signal: SocialRealtimeEnvelope = {
      id: 'event-1',
      sequence: 1,
      leagueId: 'league-1',
      seasonId: 'season-1',
      channel: 'activity',
      event: 'social:season-started',
      payload: { seasonId: 'season-2' },
      occurredAt: '2026-12-22T00:00:00.000Z',
    };
    const onEvent = vi.fn();
    await socialPubSub.start(onEvent);
    await socialPubSub.publish(signal);

    const [channel, message] = mocks.publish.mock.calls[0] as [string, string];
    expect(channel).toBe('social-events:league-1:season-1');
    // The same message, as another instance would have sent it.
    mocks.onMessage?.(
      'social-events:*',
      channel,
      JSON.stringify({ ...JSON.parse(message), instanceId: 'another-instance' })
    );

    expect(onEvent).toHaveBeenCalledWith(signal);
  });
});
