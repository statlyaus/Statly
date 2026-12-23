import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueNotification: {
      updateMany: mocks.updateMany,
    },
  },
}));

import { PATCH } from './route';

describe('PATCH /api/notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.updateMany.mockResolvedValue({ count: 1 });
  });

  it('rejects requests with more than 100 notification ids', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `notif-${i}`);
    const request = new NextRequest('http://localhost/api/notifications', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    });

    const response = await PATCH(request);

    expect(response.status).toBe(400);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('deduplicates notification ids before updating', async () => {
    const request = new NextRequest('http://localhost/api/notifications', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: ['notif-1', 'notif-1', 'notif-2'] }),
    });

    const response = await PATCH(request);

    expect(response.status).toBe(200);
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['notif-1', 'notif-2'] },
        }),
      })
    );
  });
});
