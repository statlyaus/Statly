import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  leagueMember: { findFirst: vi.fn(async () => ({ notificationSettingsJson: null })) },
  leagueNotification: { updateMany: vi.fn() },
  notificationDelivery: {
    createMany: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(async () => ({ count: 0 })),
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/firebaseAdmin', () => ({
  firebaseAdminIsDisabled: () => false,
  adminAuth: {
    getUsers: async (ids: Array<{ uid: string }>) => ({
      users: ids.map(({ uid }) => ({ uid, email: `${uid}@example.com`, emailVerified: true })),
      notFound: [],
    }),
  },
}));

import { markPostNotificationsRead } from '@/server/leagues/social/socialNotifications';
import { dispatchPendingEmailNotifications } from '@/server/notifications/emailDispatcher';
import { enqueueEmailNotification, renderStatlyEmail } from '@/server/notifications/emailOutbox';
import {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
} from '@/server/notifications/unsubscribeToken';

describe('Signed one-click unsubscribe tokens', () => {
  const SECRET = 'test-unsubscribe-secret-123';

  it('round-trips a valid token and rejects tampered or expired tokens', () => {
    const nowMs = Date.parse('2026-12-13T12:00:00Z');
    const token = createUnsubscribeToken(
      { userId: 'user-1', leagueId: 'league-1', ttlSeconds: 3600, nowMs },
      SECRET
    );

    expect(verifyUnsubscribeToken(token, { secret: SECRET, nowMs: nowMs + 60_000 })).toEqual({
      userId: 'user-1',
      leagueId: 'league-1',
      exp: Math.floor(nowMs / 1000) + 3600,
    });

    // Tampered signature
    expect(verifyUnsubscribeToken(`${token}x`, { secret: SECRET, nowMs })).toBeNull();
    // Wrong secret
    expect(verifyUnsubscribeToken(token, { secret: 'wrong-secret', nowMs })).toBeNull();
    // Expired
    expect(
      verifyUnsubscribeToken(token, { secret: SECRET, nowMs: nowMs + 3700 * 1000 })
    ).toBeNull();
  });
});

describe('Email rendering and Resend outbox dispatcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('escapes HTML in email content and includes CTA and unsubscribe footer', () => {
    const rendered = renderStatlyEmail({
      heading: 'Trade offer from <script>alert(1)</script>',
      bodyLines: ['You have a new offer & counter.'],
      ctaLabel: 'Review trade',
      ctaUrl: 'https://statly.com.au/leagues/l1?tab=trades',
      unsubscribeUrl: 'https://statly.com.au/api/notifications/unsubscribe?token=abc',
    });

    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;');
    expect(rendered.html).toContain('Review trade');
    expect(rendered.html).toContain('Unsubscribe</a>');
    expect(rendered.text).toContain('Unsubscribe from Statly league emails');
  });

  it('enqueues idempotent email deliveries with skipDuplicates', async () => {
    prismaMock.notificationDelivery.createMany.mockResolvedValue({ count: 1 });

    await enqueueEmailNotification(prismaMock as never, {
      userId: 'user-1',
      leagueId: 'league-1',
      eventKey: 'trade:t1:proposed',
      eventType: 'TRADE_PROPOSED',
      subject: 'New trade offer',
      heading: 'New trade offer',
      bodyLines: ['Check your league trade centre.'],
    });

    expect(prismaMock.notificationDelivery.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            userId: 'user-1',
            eventKey: 'trade:t1:proposed',
            channel: 'EMAIL',
            status: 'PENDING',
          }),
        ],
      })
    );
  });

  it('dispatches pending deliveries via Resend with RFC 8058 one-click unsubscribe headers', async () => {
    prismaMock.notificationDelivery.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValue({ count: 1 });
    prismaMock.notificationDelivery.findMany.mockResolvedValue([
      {
        id: 'del-1',
        userId: 'user-1',
        leagueId: 'league-1',
        subject: 'Draft starts in 2 hours',
        textBody: 'Your draft starts soon.',
        htmlBody: '<p>Your draft starts soon.</p>',
        attempts: 0,
        createdAt: new Date('2026-12-13T11:55:00Z'),
      },
      {
        id: 'del-2',
        userId: 'user-2',
        leagueId: 'league-1',
        subject: 'Trade accepted',
        textBody: 'Your trade was accepted.',
        htmlBody: null,
        attempts: 1,
        createdAt: new Date('2026-12-13T11:55:00Z'),
      },
    ]);
    prismaMock.notificationDelivery.update.mockResolvedValue({});

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'resend-msg-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }));

    const result = await dispatchPendingEmailNotifications(prismaMock as never, {
      apiKey: 're_test_key',
      fromAddress: 'Statly <notifications@statly.com.au>',
      baseUrl: 'https://statly.com.au',
      unsubscribeSecret: 'secret-123',
      fetchImpl: fetchMock,
      now: new Date('2026-12-13T12:00:00Z'),
    });

    expect(result).toEqual({ checked: 2, sent: 1, failed: 1, skipped: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      headers?: Record<string, string>;
    };
    expect(firstBody.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(firstBody.headers?.['List-Unsubscribe']).toContain(
      '/api/notifications/unsubscribe?token='
    );

    // The attempt is counted before the send.
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'del-2', attempts: 1 }),
        data: { attempts: 2 },
      })
    );
    expect(prismaMock.notificationDelivery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'del-1' },
        data: expect.objectContaining({
          status: 'SENT',
          providerMessageId: 'resend-msg-1',
        }),
      })
    );
    expect(prismaMock.notificationDelivery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'del-2' },
        data: expect.objectContaining({ status: 'FAILED' }),
      })
    );
  });

  it('marks deliveries SKIPPED when RESEND_API_KEY is absent', async () => {
    prismaMock.notificationDelivery.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValue({ count: 1 });
    prismaMock.notificationDelivery.findMany.mockResolvedValue([
      {
        id: 'del-1',
        userId: 'user-1',
        leagueId: null,
        subject: 'Hello',
        textBody: 'Hi',
        htmlBody: null,
        attempts: 0,
        createdAt: new Date('2026-12-13T11:55:00Z'),
      },
    ]);
    prismaMock.notificationDelivery.update.mockResolvedValue({});

    const result = await dispatchPendingEmailNotifications(prismaMock as never, { apiKey: '' });
    expect(result).toEqual({ checked: 1, sent: 0, failed: 0, skipped: 1 });
    expect(prismaMock.notificationDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'del-1' }),
        data: expect.objectContaining({ status: 'SKIPPED' }),
      })
    );
  });
});

describe('markPostNotificationsRead', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks both post notifications and REPLY notifications belonging to that post as read', async () => {
    prismaMock.leagueNotification.updateMany.mockResolvedValue({ count: 2 });

    await markPostNotificationsRead(
      {
        leagueId: 'league-1',
        seasonId: 'season-1',
        memberId: 'member-1',
        userId: 'user-1',
        teamName: 'My Team',
        canManage: false,
        mutedUntil: null,
        standardsAccepted: true,
        canPublish: true,
      } as unknown as Parameters<typeof markPostNotificationsRead>[0],
      'post-42'
    );

    expect(prismaMock.leagueNotification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          leagueId: 'league-1',
          seasonId: 'season-1',
          recipientMemberId: 'member-1',
          readAt: null,
          OR: [{ postId: 'post-42' }, { reply: { postId: 'post-42' } }],
        }),
      })
    );
  });
});
