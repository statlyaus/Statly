import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const isCronOrSchedulerAuthorizedMock = vi.hoisted(() => vi.fn());
const dispatchPendingEmailNotificationsMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/cronAuth', () => ({
  isCronOrSchedulerAuthorized: isCronOrSchedulerAuthorizedMock,
}));

vi.mock('@/server/notifications/emailDispatcher', () => ({
  dispatchPendingEmailNotifications: dispatchPendingEmailNotificationsMock,
}));

import { GET, POST } from './route';

describe('/api/cron/notifications/email', () => {
  beforeEach(() => {
    isCronOrSchedulerAuthorizedMock.mockReset();
    dispatchPendingEmailNotificationsMock.mockReset();
  });

  it('rejects unauthorized requests with 401', async () => {
    isCronOrSchedulerAuthorizedMock.mockResolvedValue(false);
    const response = await GET(new NextRequest('http://localhost/api/cron/notifications/email'));
    expect(response.status).toBe(401);
    expect(dispatchPendingEmailNotificationsMock).not.toHaveBeenCalled();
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
  });
});
