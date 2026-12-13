import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const prismaMock = vi.hoisted(() => ({
  playerMatchStat: { findFirst: vi.fn() },
  playerSeasonStat: { findFirst: vi.fn() },
}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const NOW = Date.parse('2026-11-18T00:00:00Z');

describe('current AFL stats season', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    prismaMock.playerSeasonStat.findFirst.mockResolvedValue(null);
  });

  it('is the latest season in PostgreSQL PlayerMatchStat', async () => {
    prismaMock.playerMatchStat.findFirst.mockResolvedValue({ season: 2026 });
    const { resolveCurrentStatsSeason } = await import('./currentStatsSeason');

    await expect(resolveCurrentStatsSeason(NOW)).resolves.toBe(2026);
    expect(prismaMock.playerMatchStat.findFirst).toHaveBeenCalledWith({
      orderBy: { season: 'desc' },
      select: { season: true },
    });
  });

  it('caches for an hour, then reads again', async () => {
    prismaMock.playerMatchStat.findFirst
      .mockResolvedValueOnce({ season: 2025 })
      .mockResolvedValueOnce({ season: 2026 });
    const { resolveCurrentStatsSeason } = await import('./currentStatsSeason');

    await expect(resolveCurrentStatsSeason(NOW)).resolves.toBe(2025);
    await expect(resolveCurrentStatsSeason(NOW + 30 * 60 * 1000)).resolves.toBe(2025);
    await expect(resolveCurrentStatsSeason(NOW + 61 * 60 * 1000)).resolves.toBe(2026);
  });

  it('falls back to the calendar year without caching when the read fails or is empty', async () => {
    prismaMock.playerMatchStat.findFirst
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce(null);
    const { resolveCurrentStatsSeason } = await import('./currentStatsSeason');

    await expect(resolveCurrentStatsSeason(NOW)).resolves.toBe(2026);
    await expect(resolveCurrentStatsSeason(NOW)).resolves.toBe(2026);
    expect(prismaMock.playerMatchStat.findFirst).toHaveBeenCalledTimes(2);
  });
});
