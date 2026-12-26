import { NextRequest } from 'next/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { startDraftWorkerIfNeeded, reconcileDueDrafts } = vi.hoisted(() => ({
  startDraftWorkerIfNeeded: vi.fn(),
  reconcileDueDrafts: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/server/draft/draftWorkerSwitch', () => ({ startDraftWorkerIfNeeded }));
vi.mock('@/server/draft/services/DraftStartReconciler', () => ({
  draftStartReconciler: { reconcileDueDrafts },
}));

import { POST } from './route';

const post = (secret?: string) =>
  POST(
    new NextRequest('http://localhost/api/cron/draft-worker', {
      method: 'POST',
      headers: secret ? { authorization: `Bearer ${secret}` } : {},
    })
  );

describe('POST /api/cron/draft-worker', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'cron-secret');
    startDraftWorkerIfNeeded.mockResolvedValue('not-needed');
    reconcileDueDrafts.mockResolvedValue({ refused: 1 });
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, 'wrong'])('refuses a caller with the secret %j', async (secret) => {
    const response = await post(secret);

    expect(response.status).toBe(401);
    expect(startDraftWorkerIfNeeded).not.toHaveBeenCalled();
    expect(reconcileDueDrafts).not.toHaveBeenCalled();
  });

  it('checks the worker, then runs the start pass even when no worker is needed', async () => {
    const response = await post('cron-secret');

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      ok: true,
      worker: 'not-needed',
      starts: { refused: 1 },
    });
  });

  it('leaves drafts alone where the switch is not set up', async () => {
    startDraftWorkerIfNeeded.mockResolvedValue('off');

    expect(await (await post('cron-secret')).json()).toEqual({
      ok: true,
      worker: 'off',
      starts: null,
    });
    expect(reconcileDueDrafts).not.toHaveBeenCalled();
  });

  it('answers 500 and starts no draft when the worker could not be started', async () => {
    startDraftWorkerIfNeeded.mockRejectedValue(new Error('Cloud Run answered 403'));

    const response = await post('cron-secret');

    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('403');
    expect(reconcileDueDrafts).not.toHaveBeenCalled();
  });
});
