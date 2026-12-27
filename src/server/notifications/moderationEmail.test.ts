import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  notificationDelivery: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  getUsers: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({ prisma: db }));
vi.mock('@/lib/firebaseAdmin', () => ({
  firebaseAdminIsDisabled: () => false,
  adminAuth: { getUsers: db.getUsers },
}));

import { PUBLIC_CONTACT_EMAIL } from '@/lib/publicContact';

import { dispatchPendingEmailNotifications } from './emailDispatcher';
import { MODERATION_REPORT_EVENT } from './moderationEmail';

const now = new Date('2026-12-26T12:00:00Z');

async function sendReport() {
  const fetchFn = vi.fn(async () => Response.json({ id: 'sent-1' }));
  const result = await dispatchPendingEmailNotifications(db as never, {
    apiKey: 'key',
    fetchImpl: fetchFn as never,
    unsubscribeSecret: 'secret',
    now,
  });
  const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
  return { result, sent: JSON.parse(String(init.body)) as Record<string, unknown> };
}

describe('a chat report’s email to Statly', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.notificationDelivery.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValue({ count: 1 });
    db.notificationDelivery.update.mockResolvedValue({});
    db.notificationDelivery.findMany.mockResolvedValue([
      {
        id: 'delivery-1',
        userId: 'reporter-1',
        leagueId: null,
        eventType: MODERATION_REPORT_EVENT,
        subject: 'Report to review: message, hate',
        textBody: 'Reported text: words',
        htmlBody: '<p>Reported text: words</p>',
        attempts: 0,
        createdAt: new Date('2026-12-26T11:55:00Z'),
      },
    ]);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('goes to the moderation address, never to the coach who reported', async () => {
    vi.stubEnv('MODERATION_EMAIL', ' reports@example.com ');
    const { sent } = await sendReport();

    expect(sent.to).toEqual(['reports@example.com']);
    expect(db.getUsers).not.toHaveBeenCalled();
    // An unsubscribe link here would turn the reporter's own emails off.
    expect(JSON.stringify(sent).toLowerCase()).not.toContain('unsubscribe');
  });

  it('falls back to the published contact when no address is set', async () => {
    vi.stubEnv('MODERATION_EMAIL', '');
    expect((await sendReport()).sent.to).toEqual([PUBLIC_CONTACT_EMAIL]);
  });

  it('is never skipped for being old', async () => {
    await sendReport();
    expect(db.notificationDelivery.updateMany.mock.calls[0]?.[0]).toMatchObject({
      where: { eventType: { not: MODERATION_REPORT_EVENT } },
      data: { status: 'SKIPPED' },
    });
  });
});
