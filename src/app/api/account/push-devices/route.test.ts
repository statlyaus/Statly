import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userId: vi.fn(),
  check: vi.fn(),
  register: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.userId }));
vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { api: {} },
  withRateLimit: () => mocks.check,
}));
vi.mock('@/server/notifications/pushDevices', () => ({
  registerPushDevice: mocks.register,
  removePushDevice: mocks.remove,
}));
vi.mock('@/lib/logger', () => ({ logger: { apiError: vi.fn() } }));

import { DELETE, POST } from './route';

const TOKEN = 'ExponentPushToken[abcDEF_123-xyz]';
const request = (method: string, body: unknown) =>
  new NextRequest('http://localhost/api/account/push-devices', {
    method,
    body: JSON.stringify(body),
  });

describe('/api/account/push-devices', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.userId.mockResolvedValue('user-1');
    mocks.check.mockResolvedValue({ success: true });
  });

  it('signs the phone up for the signed-in coach, whoever the body names', async () => {
    const response = await POST(
      request('POST', { token: TOKEN, platform: 'ios', userId: 'somebody-else' })
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(mocks.register).toHaveBeenCalledWith({
      userId: 'user-1',
      token: TOKEN,
      platform: 'ios',
    });
  });

  it('removes only by the signed-in coach and token', async () => {
    const response = await DELETE(request('DELETE', { token: TOKEN }));
    expect(response.status).toBe(200);
    expect(mocks.remove).toHaveBeenCalledWith({ userId: 'user-1', token: TOKEN });
  });

  it.each([
    { token: 'not-a-token', platform: 'ios' },
    { token: 'ExponentPushToken[]', platform: 'ios' },
    { token: `${TOKEN} `, platform: 'ios' },
    { token: TOKEN, platform: 'web' },
    { token: TOKEN },
    null,
  ])('refuses %j', async (body) => {
    expect((await POST(request('POST', body))).status).toBe(400);
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it('refuses a caller who is signed out or asks too often', async () => {
    mocks.userId.mockResolvedValueOnce(null);
    expect((await POST(request('POST', { token: TOKEN, platform: 'ios' }))).status).toBe(401);

    mocks.check.mockResolvedValueOnce({
      success: false,
      status: 429,
      headers: { 'Retry-After': '9' },
    });
    const limited = await DELETE(request('DELETE', { token: TOKEN }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('9');
    expect(mocks.register).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});
