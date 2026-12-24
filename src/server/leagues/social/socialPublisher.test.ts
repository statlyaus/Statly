import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  outboxFindMany: vi.fn(),
  outboxUpdateMany: vi.fn(),
  outboxUpdate: vi.fn(),
  publishRealtime: vi.fn(),
  loggerWarn: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    socialOutboxEvent: {
      findMany: mocks.outboxFindMany,
      updateMany: mocks.outboxUpdateMany,
      update: mocks.outboxUpdate,
    },
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: { warn: mocks.loggerWarn },
}));

vi.mock('./socialSocket', () => ({
  publishLeagueSocialRealtimeEvent: mocks.publishRealtime,
}));

import { flushSocialOutboxBatch } from './socialPublisher';

describe('league social outbox publisher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.outboxUpdateMany.mockResolvedValue({ count: 1 });
    mocks.outboxUpdate.mockResolvedValue({});
    mocks.publishRealtime.mockResolvedValue(undefined);
  });

  it('uses authoritative outbox routing while extracting payloads from legacy envelopes', async () => {
    const createdAt = new Date('2026-07-19T10:00:00.000Z');
    mocks.outboxFindMany.mockResolvedValueOnce([{ sequence: 12 }]).mockResolvedValueOnce([
      {
        sequence: 12,
        id: 'outbox-12',
        leagueId: 'league-1',
        seasonId: 'season-1',
        channel: 'ACTIVITY',
        actorUserId: null,
        eventType: 'social:activity',
        aggregateType: 'activity',
        aggregateId: 'message-1',
        payloadJson: {
          id: 'legacy-id',
          sequence: 2,
          leagueId: 'wrong-league',
          seasonId: 'wrong-season',
          channel: 'chat',
          event: 'social:message',
          payload: {
            id: 'message-1',
            type: 'system',
            content: 'Jordan Example was drafted.',
          },
          occurredAt: '2025-01-01T00:00:00.000Z',
        },
        status: 'PROCESSING',
        attempts: 1,
        availableAt: createdAt,
        lockedAt: createdAt,
        lockedBy: 'claim',
        publishedAt: null,
        lastError: null,
        createdAt,
      },
    ]);

    await expect(flushSocialOutboxBatch({} as never)).resolves.toBe(1);

    expect(mocks.publishRealtime).toHaveBeenCalledWith(
      {},
      {
        id: 'outbox-12',
        sequence: 12,
        leagueId: 'league-1',
        seasonId: 'season-1',
        channel: 'activity',
        event: 'social:activity',
        payload: {
          id: 'message-1',
          type: 'system',
          content: 'Jordan Example was drafted.',
        },
        occurredAt: createdAt.toISOString(),
      }
    );
    expect(mocks.outboxUpdate).not.toHaveBeenCalled();
    expect(mocks.outboxUpdateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ sequence: { in: [12] }, status: 'PROCESSING' }),
        data: expect.objectContaining({ status: 'PUBLISHED', lockedBy: null, lastError: null }),
      })
    );
  });

  it('announces a new season to the ended season’s room', async () => {
    const createdAt = new Date('2026-12-22T00:00:00.000Z');
    mocks.outboxFindMany.mockResolvedValueOnce([{ sequence: 20 }]).mockResolvedValueOnce([
      {
        sequence: 20,
        id: 'outbox-20',
        leagueId: 'league-1',
        seasonId: 'season-1',
        channel: 'ACTIVITY',
        eventType: 'social:season-started',
        payloadJson: { seasonId: 'season-2' },
        attempts: 1,
        createdAt,
      },
    ]);

    await expect(flushSocialOutboxBatch({} as never)).resolves.toBe(1);

    expect(mocks.publishRealtime).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        leagueId: 'league-1',
        seasonId: 'season-1',
        event: 'social:season-started',
        payload: { seasonId: 'season-2' },
      })
    );
  });

  it('batches published rows into one updateMany while marking failed rows individually', async () => {
    const createdAt = new Date('2026-07-19T10:00:00.000Z');
    const makeRow = (sequence: number) => ({
      sequence,
      id: `outbox-${sequence}`,
      leagueId: 'league-1',
      seasonId: 'season-1',
      channel: 'CHAT',
      actorUserId: 'user-1',
      eventType: 'social:message',
      aggregateType: 'message',
      aggregateId: `msg-${sequence}`,
      payloadJson: { id: `msg-${sequence}`, content: 'hi' },
      status: 'PROCESSING',
      attempts: 1,
      availableAt: createdAt,
      lockedAt: createdAt,
      lockedBy: 'claim',
      publishedAt: null,
      lastError: null,
      createdAt,
    });
    mocks.outboxFindMany
      .mockResolvedValueOnce([{ sequence: 1 }, { sequence: 2 }, { sequence: 3 }])
      .mockResolvedValueOnce([makeRow(1), makeRow(2), makeRow(3)]);
    mocks.publishRealtime
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('socket timeout'))
      .mockResolvedValueOnce(undefined);

    await expect(flushSocialOutboxBatch({} as never)).resolves.toBe(2);

    // 1 updateMany for claiming + 1 batched updateMany for both published rows.
    expect(mocks.outboxUpdateMany).toHaveBeenCalledTimes(2);
    expect(mocks.outboxUpdateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ sequence: { in: [1, 3] }, status: 'PROCESSING' }),
        data: expect.objectContaining({ status: 'PUBLISHED', lockedBy: null, lastError: null }),
      })
    );
    expect(mocks.outboxUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.outboxUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sequence: 2 },
        data: expect.objectContaining({ status: 'FAILED', lastError: 'socket timeout' }),
      })
    );
  });
});
