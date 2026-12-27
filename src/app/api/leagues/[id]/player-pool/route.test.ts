import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  loadLeaguePlayer: vi.fn(),
  loadLeaguePlayers: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.getAuthenticatedUserId }));
vi.mock('@/server/players/leaguePlayers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/players/leaguePlayers')>()),
  loadLeaguePlayer: mocks.loadLeaguePlayer,
  loadLeaguePlayers: mocks.loadLeaguePlayers,
}));

import { LeaguePlayersError } from '@/server/players/leaguePlayers';

import { GET as getPlayer } from '../players/[playerId]/route';
import { GET as getPlayers } from './route';

const list = (query = '') =>
  getPlayers(new NextRequest(`http://localhost/api/leagues/league-1/player-pool${query}`), {
    params: Promise.resolve({ id: 'league-1' }),
  });
const one = () =>
  getPlayer(new NextRequest('http://localhost/api/leagues/league-1/players/player-1'), {
    params: Promise.resolve({ id: 'league-1', playerId: 'player-1' }),
  });

describe('GET /api/leagues/[id]/player-pool', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.loadLeaguePlayers.mockResolvedValue({ players: [] });
    mocks.loadLeaguePlayer.mockResolvedValue({ id: 'player-1' });
  });

  it('needs a sign-in', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(null);

    expect((await list()).status).toBe(401);
    expect((await one()).status).toBe(401);
    expect(mocks.loadLeaguePlayers).not.toHaveBeenCalled();
    expect(mocks.loadLeaguePlayer).not.toHaveBeenCalled();
  });

  it('asks as the signed-in coach, bounds the page and never lets the answer be cached', async () => {
    const response = await list(
      '?search=daicos&position=mid&availability=waivers&sort=goals&offset=-5&limit=5000'
    );

    expect(mocks.loadLeaguePlayers).toHaveBeenCalledWith('league-1', 'user-1', {
      search: 'daicos',
      position: 'MID',
      availability: 'waivers',
      sort: 'goals',
      offset: 0,
      limit: 100,
    });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect((await one()).headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('passes on a refusal and hides anything unexpected', async () => {
    mocks.loadLeaguePlayers.mockRejectedValue(
      new LeaguePlayersError('League membership required', 403)
    );
    mocks.loadLeaguePlayer.mockRejectedValue(new Error('connection to 10.0.0.1 refused'));

    expect((await list()).status).toBe(403);
    const failed = await one();
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain('10.0.0.1');
  });
});
