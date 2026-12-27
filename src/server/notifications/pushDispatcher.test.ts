import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { dispatchPendingPushNotifications } from './pushDispatcher';
import type { PushEventType } from './pushOutbox';

const CHANNELS: Record<PushEventType, string> = {
  DRAFT_ON_THE_CLOCK: 'drafts',
  DRAFT_REMINDER: 'drafts',
  LINEUP_REMINDER: 'lineups',
  TRADE_PROPOSED: 'trades',
  TRADE_COUNTERED: 'trades',
  TRADE_ACCEPTED: 'trades',
  TRADE_COMPLETED: 'trades',
  TRADE_DECLINED: 'trades',
  TRADE_REJECTED: 'trades',
  TRADE_WITHDRAWN: 'trades',
  TRADE_VETOED: 'trades',
  TRADE_EXPIRED: 'trades',
  TRADE_INVALIDATED: 'trades',
  WAIVER_SUCCESSFUL: 'trades',
  WAIVER_FAILED: 'trades',
  DIRECT_MESSAGE: 'chat',
  MENTION: 'chat',
  REPLY: 'chat',
  ANNOUNCEMENT: 'chat',
};

describe('the Android channel of a phone notification', () => {
  it('is the one its kind belongs to', async () => {
    const now = new Date();
    const types = Object.keys(CHANNELS);
    const messages: Array<{ title: string; channelId?: string }> = [];
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const sent = JSON.parse(String(init?.body)) as typeof messages;
      messages.push(...sent);
      return Response.json({ data: sent.map(() => ({ status: 'ok' })) });
    });
    const prisma = {
      notificationDelivery: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findMany: vi.fn().mockResolvedValue(
          types.map((eventType) => ({
            id: eventType,
            userId: 'user-1',
            leagueId: 'league-1',
            eventKey:
              eventType === 'DRAFT_ON_THE_CLOCK' ? 'draft:draft-1:on-the-clock:1' : eventType,
            eventType,
            subject: eventType,
            textBody: 'Body',
            path: '/home',
            status: 'PENDING',
            attempts: 0,
            createdAt: now,
          }))
        ),
      },
      draft: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'draft-1',
            status: 'LIVE',
            currentPick: 1,
            pickDeadlineAt: new Date(now.getTime() + 60_000),
            schedulingVersion: 1,
          },
        ]),
      },
      pushDevice: {
        findMany: vi.fn().mockResolvedValue([{ id: 'phone', userId: 'user-1', token: 'token' }]),
        deleteMany: vi.fn(),
      },
    };

    await dispatchPendingPushNotifications(prisma as never, {
      now,
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(Object.fromEntries(messages.map((sent) => [sent.title, sent.channelId]))).toEqual(
      CHANNELS
    );
  });

  it('is one the app creates', () => {
    const app = readFileSync('mobile/src/push/device.ts', 'utf8');
    const created = [...app.matchAll(/setNotificationChannelAsync\(\s*'([^']+)'/g)].map(
      ([, id]) => id
    );
    expect(new Set(created)).toEqual(new Set(Object.values(CHANNELS)));
  });
});
