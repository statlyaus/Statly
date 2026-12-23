import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userId: vi.fn(),
  canManageLeague: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND');
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));

vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserIdFromServerContext: mocks.userId }));
vi.mock('@/server/leagues/membership', () => ({ canManageLeague: mocks.canManageLeague }));
vi.mock('@/components/league/social/SocialReportsPanel', () => ({ default: () => null }));

import LeagueSocialReportsPage from '@/app/(app)/leagues/[id]/social/reports/page';

const open = () => LeagueSocialReportsPage({ params: Promise.resolve({ id: 'league-1' }) });

describe('league reports page', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends a signed-out visitor to sign in and back', async () => {
    mocks.userId.mockResolvedValue(null);
    await expect(open()).rejects.toThrow(
      'REDIRECT /login?next=%2Fleagues%2Fleague-1%2Fsocial%2Freports'
    );
  });

  it('is a 404 for anyone who does not manage the league', async () => {
    mocks.userId.mockResolvedValue('member');
    mocks.canManageLeague.mockResolvedValue(false);
    await expect(open()).rejects.toThrow('NOT_FOUND');
    expect(mocks.canManageLeague).toHaveBeenCalledWith('league-1', 'member');
  });

  it('opens for a commissioner', async () => {
    mocks.userId.mockResolvedValue('co');
    mocks.canManageLeague.mockResolvedValue(true);
    await expect(open()).resolves.toBeTruthy();
  });
});
