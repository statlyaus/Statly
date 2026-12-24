import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUniqueOrThrow: vi.fn(),
  update: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueMember: { findMany: mocks.findMany },
    $transaction: async (work: (tx: unknown) => unknown) =>
      work({
        $queryRaw: async () => [],
        leagueMember: { findUniqueOrThrow: mocks.findUniqueOrThrow, update: mocks.update },
      }),
  },
}));

import { createUnsubscribeToken } from '@/server/notifications/unsubscribeToken';

import { GET, POST } from './route';

const BASE = 'http://internal:8080/api/notifications/unsubscribe';

function post(token: string, body: string) {
  return POST(
    new NextRequest(`${BASE}?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
  );
}

describe('/api/notifications/unsubscribe', () => {
  let token: string;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'test-secret');
    token = createUnsubscribeToken({ userId: 'coach', leagueId: 'league-1' });
    mocks.findUniqueOrThrow.mockResolvedValue({ notificationSettingsJson: { tradePush: false } });
    mocks.findMany.mockResolvedValue([
      {
        id: 'member-1',
        notificationSettingsJson: { tradePush: false },
        league: { id: 'league-1', name: 'Sunday Footy' },
      },
    ]);
  });

  it('changes nothing when the link is only opened', () => {
    const response = GET(new NextRequest(`${BASE}?token=${encodeURIComponent(token)}`));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      `/unsubscribe?token=${encodeURIComponent(token)}`
    );
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('answers a mail app directly and keeps the coach’s other settings', async () => {
    const response = await post(token, 'List-Unsubscribe=One-Click');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, updatedLeagues: 1 });
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'member-1' },
      data: { notificationSettingsJson: { tradePush: false, emailNotifications: false } },
    });
  });

  it('sends the page’s button back to the page', async () => {
    const response = await post(token, 'from=page');
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toMatch(/^\/unsubscribe\?token=[^&]+$/);
  });

  it('says so when the change did not save', async () => {
    mocks.update.mockRejectedValue(new Error('database down'));
    expect((await post(token, 'from=page')).headers.get('location')).toMatch(/&failed=1$/);
    expect((await post(token, 'List-Unsubscribe=One-Click')).status).toBe(500);
  });

  it('refuses a bad link', async () => {
    expect((await post('not-a-token', '')).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
