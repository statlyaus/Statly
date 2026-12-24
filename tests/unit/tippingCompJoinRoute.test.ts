import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ checkRateLimit: vi.fn(), transaction: vi.fn() }));

vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: async () => 'user-1' }));
vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { heavy: {} },
  withRateLimit: () => mocks.checkRateLimit,
}));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));

import { POST } from '@/app/api/tipping/comps/join/route';

function join() {
  return POST(
    new NextRequest('https://statly.test/api/tipping/comps/join', {
      method: 'POST',
      body: JSON.stringify({ code: 'K7M9P2Q4', displayName: 'Rob' }),
    })
  );
}

describe('POST /api/tipping/comps/join', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
  });

  it.each([
    [503, 'Something is wrong at our end. Try again shortly.'],
    [429, 'Too many tries. Wait a few minutes, then try again.'],
  ])('lets nobody through on a %i from the limiter, and says why', async (status, error) => {
    mocks.checkRateLimit.mockResolvedValue({ success: false, status, headers: {} });

    const response = await join();

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ success: false, error });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['a tipster already in the comp', { id: 'm1' }, 'already-member', 'comp-1'],
    ['a newcomer to a full comp', null, 'comp-full', undefined],
  ])('gives the comp id only to a member: %s', async (_label, existing, code, compId) => {
    const tx = {
      tippingComp: {
        findUnique: vi.fn(async ({ where }: { where: { inviteCode?: string } }) =>
          where.inviteCode ? { id: 'comp-1', name: 'Office Footy' } : null
        ),
      },
      tippingCompMember: {
        findUnique: vi.fn().mockResolvedValue(existing),
        count: vi.fn().mockResolvedValue(500),
      },
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'comp-1' }]),
    };
    mocks.transaction.mockImplementation((work: (t: typeof tx) => unknown) => work(tx));

    const response = await join();
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.code).toBe(code);
    expect(body.compId).toBe(compId);
  });
});
