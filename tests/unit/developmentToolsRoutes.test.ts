import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: {} }));
vi.mock('@/lib/logger', () => ({
  logger: {
    apiError: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { GET as getTestDraft, POST as createTestDraft } from '@/app/api/create-test-draft/route';

const guardedHandlers = [
  { name: 'create-test-draft POST', invoke: () => createTestDraft(request('POST')) },
  { name: 'create-test-draft GET', invoke: () => getTestDraft(request('GET')) },
] as const;

describe('disabled development tool routes', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(guardedHandlers)('returns a hidden 404 from $name', async ({ invoke }) => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('STATLY_ENABLE_DEV_TOOLS', '');

    const response = await invoke();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      error: { message: 'Not Found', code: 'NOT_FOUND' },
    });
  });
});

function request(method: string): NextRequest {
  return new NextRequest('http://localhost/api/development-tool', { method });
}
