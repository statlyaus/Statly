import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ userId: vi.fn(), startNextSeason: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.userId }));
vi.mock('@/server/leagues/startNextSeason', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  startNextSeason: mocks.startNextSeason,
}));

import { LeagueBusyError } from '@/server/leagues/leagueRowLock';
import { StartNextSeasonError } from '@/server/leagues/startNextSeason';

import { POST } from './route';

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/leagues/league-1/seasons', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: 'league-1' }) }
  );
}

describe('POST /api/leagues/[id]/seasons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.userId.mockResolvedValue('owner');
    mocks.startNextSeason.mockResolvedValue({ seasonId: 'season-2027', year: 2027 });
  });

  it('starts the season as the signed-in user and returns it', async () => {
    const response = await post({ fromSeasonId: 'season-2026', userId: 'someone-else' });

    expect(response.status).toBe(201);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: { seasonId: 'season-2027', year: 2027 },
    });
    expect(mocks.startNextSeason).toHaveBeenCalledWith({
      leagueId: 'league-1',
      userId: 'owner',
      fromSeasonId: 'season-2026',
    });
  });

  it('needs a signed-in user and the season being left', async () => {
    mocks.userId.mockResolvedValueOnce(null);
    expect((await post({ fromSeasonId: 'season-2026' })).status).toBe(401);
    expect((await post({})).status).toBe(400);
    expect(mocks.startNextSeason).not.toHaveBeenCalled();
  });

  it.each([
    [new StartNextSeasonError('OWNER_REQUIRED', 'Only the owner.', 403), 403, 'OWNER_REQUIRED'],
    [
      new StartNextSeasonError('SEASON_ALREADY_STARTED', 'Already started.', 409),
      409,
      'SEASON_ALREADY_STARTED',
    ],
    [new LeagueBusyError('league-1'), 503, 'LEAGUE_BUSY'],
  ])('passes a refusal through: %s', async (error, status, code) => {
    mocks.startNextSeason.mockRejectedValue(error);

    const response = await post({ fromSeasonId: 'season-2026' });

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject({ success: false, code });
  });

  it('does not leak an unexpected error', async () => {
    mocks.startNextSeason.mockRejectedValue(new Error('connection string'));

    const response = await post({ fromSeasonId: 'season-2026' });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: 'Failed to start the next season',
    });
  });
});
