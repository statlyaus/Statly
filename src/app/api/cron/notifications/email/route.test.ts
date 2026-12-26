import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const isCronOrSchedulerAuthorizedMock = vi.hoisted(() => vi.fn());
const dispatchPendingEmailNotificationsMock = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => ({
  dispatchPendingPushNotifications: vi.fn(),
  checkPushReceipts: vi.fn(),
}));

vi.mock('@/lib/cronAuth', () => ({
  isCronOrSchedulerAuthorized: isCronOrSchedulerAuthorizedMock,
}));

vi.mock('@/server/notifications/emailDispatcher', () => ({
  dispatchPendingEmailNotifications: dispatchPendingEmailNotificationsMock,
}));
vi.mock('@/server/notifications/pushDispatcher', () => push);

import { GET, POST } from './route';

describe('/api/cron/notifications/email', () => {
  beforeEach(() => {
    isCronOrSchedulerAuthorizedMock.mockReset();
    dispatchPendingEmailNotificationsMock.mockReset();
    push.dispatchPendingPushNotifications.mockReset();
    push.dispatchPendingPushNotifications.mockResolvedValue({
      checked: 2,
      sent: 2,
      failed: 0,
      skipped: 0,
    });
    push.checkPushReceipts.mockReset();
    push.checkPushReceipts.mockResolvedValue({ checked: 1, undelivered: 0 });
  });

  it('rejects unauthorized requests with 401', async () => {
    isCronOrSchedulerAuthorizedMock.mockResolvedValue(false);
    const response = await GET(new NextRequest('http://localhost/api/cron/notifications/email'));
    expect(response.status).toBe(401);
    expect(dispatchPendingEmailNotificationsMock).not.toHaveBeenCalled();
    expect(push.dispatchPendingPushNotifications).not.toHaveBeenCalled();
  });

  it('dispatches pending email deliveries when authorized', async () => {
    isCronOrSchedulerAuthorizedMock.mockResolvedValue(true);
    dispatchPendingEmailNotificationsMock.mockResolvedValue({
      checked: 4,
      sent: 3,
      failed: 0,
      skipped: 1,
    });

    const response = await POST(
      new NextRequest('http://localhost/api/cron/notifications/email', { method: 'POST' })
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.checked).toBe(4);
    expect(body.sent).toBe(3);
    expect(body.skipped).toBe(1);
    expect(body.push).toEqual({ checked: 2, sent: 2, failed: 0, skipped: 0 });
    expect(body.pushReceipts).toEqual({ checked: 1, undelivered: 0 });
  });

  it('still sends phone notifications when the emails fail, and reports the failure', async () => {
    isCronOrSchedulerAuthorizedMock.mockResolvedValue(true);
    dispatchPendingEmailNotificationsMock.mockRejectedValue(new Error('Firebase is down'));

    const response = await GET(new NextRequest('http://localhost/api/cron/notifications/email'));

    expect(response.status).toBe(500);
    expect(push.dispatchPendingPushNotifications).toHaveBeenCalledOnce();
    expect(push.checkPushReceipts).toHaveBeenCalledOnce();
  });
});
