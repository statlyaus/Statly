import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCategoryRankings: vi.fn(),
  resolveCurrentStatsSeason: vi.fn(),
  getAuthenticatedUserId: vi.fn(),
  findLeagueMember: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { public: {} },
  withRateLimit: () => async () => ({ success: true }),
}));

vi.mock('@/server/rankings/getCategoryRankings', () => ({
  getCategoryRankings: mocks.getCategoryRankings,
}));

vi.mock('@/server/players/currentStatsSeason', () => ({
  resolveCurrentStatsSeason: mocks.resolveCurrentStatsSeason,
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueMember: {
      findFirst: mocks.findLeagueMember,
    },
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: mocks.loggerError },
}));

import { GET } from './route';

describe('GET /api/rankings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveCurrentStatsSeason.mockResolvedValue(2026);
    mocks.getCategoryRankings.mockResolvedValue({ players: [], season: 2026 });
  });

  it('sanitizes malformed season and limit query parameters and sets public cache headers', async () => {
    const req = new NextRequest('http://localhost/api/rankings?season=-1&limit=abc');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(res.headers.get('Cache-Control')).toContain('public');
    expect(mocks.getCategoryRankings).toHaveBeenCalledWith(
      expect.objectContaining({
        season: 2026,
        limit: 0,
      })
    );
  });

  it('does not leak internal error messages on 500 responses', async () => {
    mocks.getCategoryRankings.mockRejectedValueOnce(new Error('sensitive prisma connection URI'));

    const req = new NextRequest('http://localhost/api/rankings');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(body).toEqual({
      success: false,
      error: 'Failed to fetch rankings',
    });
    expect(JSON.stringify(body)).not.toContain('sensitive prisma connection URI');
    expect(mocks.loggerError).toHaveBeenCalled();
  });

  it('passes window period through and skips auth for public standard rankings', async () => {
    const req = new NextRequest('http://localhost/api/rankings?season=2026&period=last5');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('public');
    expect(mocks.getAuthenticatedUserId).not.toHaveBeenCalled();
    expect(mocks.getCategoryRankings).toHaveBeenCalledWith(
      expect.objectContaining({
        season: 2026,
        period: 'last5',
      })
    );
  });

  it('requires authentication when a leagueId is requested', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost/api/rankings?leagueId=lg_1');
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.getCategoryRankings).not.toHaveBeenCalled();
  });

  it('denies non-members requesting league-scoped rankings', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValueOnce('user_1');
    mocks.findLeagueMember.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost/api/rankings?leagueId=lg_1');
    const res = await GET(req);

    expect(res.status).toBe(403);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.getCategoryRankings).not.toHaveBeenCalled();
  });

  it('passes member league categories and directions with private no-store caching', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValueOnce('user_1');
    mocks.findLeagueMember.mockResolvedValueOnce({
      isActive: true,
      status: 'ACTIVE',
      league: {
        id: 'lg_1',
        name: 'Punt Club',
        categoriesJson: ['goals', 'hitouts', 'turnovers'],
        settings: {
          categoryDirectionsJson: { turnovers: 'LOW_WINS' },
        },
      },
    });

    const req = new NextRequest('http://localhost/api/rankings?leagueId=lg_1&period=last3');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.getCategoryRankings).toHaveBeenCalledWith(
      expect.objectContaining({
        period: 'last3',
        categories: ['goals', 'hitouts', 'turnovers'],
        categoryDirections: {
          goals: 'HIGH_WINS',
          hitouts: 'HIGH_WINS',
          turnovers: 'LOW_WINS',
        },
      })
    );
  });
});
