import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  playerFindMany: vi.fn(),
  matchStatFindMany: vi.fn(),
  matchStatFindFirst: vi.fn(),
  seasonStatFindFirst: vi.fn(),
  seasonStatRows: vi.fn(),
  loggerError: vi.fn(),
  loggerWarn: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: mocks.loggerError, warn: mocks.loggerWarn },
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: mocks.seasonStatRows,
    player: { findMany: mocks.playerFindMany },
    playerMatchStat: {
      findMany: mocks.matchStatFindMany,
      findFirst: mocks.matchStatFindFirst,
    },
    playerSeasonStat: {
      findFirst: mocks.seasonStatFindFirst,
    },
  },
}));
// Rate limiting is covered in tests/unit/publicPlayerRoutesRateLimit.test.ts; never reach Redis here.
vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { public: {} },
  withRateLimit: () => async () => ({ success: true }),
}));

import { GET } from './route';

describe('GET /api/players/[id]/matches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.playerFindMany.mockResolvedValue([
      {
        id: 'player-1',
        name: 'Test Player',
        externalIdentities: [{ externalId: 'ply_test_player' }],
      },
    ]);
    mocks.matchStatFindFirst.mockResolvedValue({ season: 2025 });
    mocks.seasonStatFindFirst.mockResolvedValue(null);
    mocks.seasonStatRows.mockResolvedValue([]);
  });

  it('returns an empty history when no PlayerMatchStat rows exist', async () => {
    mocks.matchStatFindMany.mockResolvedValue([]);

    const response = await GET(new NextRequest('http://localhost/api/players/player-1/matches'), {
      params: Promise.resolve({ id: 'player-1' }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, data: [] });
  });

  it('preserves operational database errors as 500', async () => {
    mocks.matchStatFindMany.mockRejectedValue(new Error('PostgreSQL unavailable'));

    const response = await GET(new NextRequest('http://localhost/api/players/player-1/matches'), {
      params: Promise.resolve({ id: 'player-1' }),
    });

    expect(response.status).toBe(500);
    expect(mocks.loggerError).toHaveBeenCalledWith(
      'Failed to fetch player matches',
      expect.any(Error),
      { playerId: 'player-1' }
    );
  });

  it('returns PostgreSQL PlayerMatchStat rows with venue and matchDate joined from AflMatch', async () => {
    mocks.matchStatFindMany.mockResolvedValue([
      {
        season: 2025,
        roundNumber: 5,
        team: 'Adelaide',
        opposition: 'Geelong',
        playerName: 'Test Player',
        statsJson: {
          kicks: 10,
          handballs: 18,
          disposals: 28,
          goals: 0,
          tackles: 2,
          hit_outs: 3,
          inside_50s: 4,
          contested_possessions: 14,
          effective_disposals: 20,
          score_involvements: 4,
          tog_pct: 63,
        },
        match: {
          startTimeUtc: new Date('2025-04-12T05:00:00.000Z'),
          venue: 'Adelaide Oval',
        },
      },
    ]);

    const response = await GET(new NextRequest('http://localhost/api/players/player-1/matches'), {
      params: Promise.resolve({ id: 'player-1' }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      season: 2025,
      round: 5,
      opponent: 'Geelong',
      venue: 'Adelaide Oval',
      matchDate: '2025-04-12T05:00:00.000Z',
      stats: {
        kicks: 10,
        disposals: 28,
        tackles: 2,
        hitouts: 3,
        inside_50s: 4,
        contested_possessions: 14,
        effective_disposals: 20,
        score_involvements: 4,
        time_on_ground_percentage: 63,
      },
    });
  });
});
