import { NextRequest } from 'next/server';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET, POST } from './route';

vi.mock('@/server/draft/lobbyActivityRetention', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/draft/lobbyActivityRetention')>()),
  pruneLobbyActivity: vi.fn(async () => ({ count: 0, cutoff: new Date() })),
}));

const URL_BASE = 'http://localhost/api/cron/prune-lobby';

describe('GET /api/cron/prune-lobby authorization', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects every request when CRON_SECRET is unset outside development', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', '');

    const response = await GET(
      new NextRequest(URL_BASE, { headers: { authorization: 'Bearer anything' } })
    );

    expect(response.status).toBe(401);
  });

  it('rejects a wrong secret', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'cron-secret');

    const response = await GET(
      new NextRequest(URL_BASE, { headers: { authorization: 'Bearer wrong-secret' } })
    );

    expect(response.status).toBe(401);
  });

  it('accepts the correct secret', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'cron-secret');

    const response = await GET(
      new NextRequest(URL_BASE, { headers: { authorization: 'Bearer cron-secret' } })
    );

    expect(response.status).toBe(200);
  });


  it('accepts POST requests from Cloud Scheduler', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'cron-secret');

    const response = await POST(
      new NextRequest(URL_BASE, {
        method: 'POST',
        headers: { authorization: 'Bearer cron-secret' },
      })
    );

    expect(response.status).toBe(200);
  });
});
