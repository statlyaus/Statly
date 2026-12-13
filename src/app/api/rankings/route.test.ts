import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCategoryRankings: vi.fn(),
  resolveCurrentStatsSeason: vi.fn(),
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
});
