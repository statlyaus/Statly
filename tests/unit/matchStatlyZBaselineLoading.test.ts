import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => {
  const prisma = { playerMatchStat: { findMany: mocks.findMany } };
  return { default: prisma, prisma };
});

import {
  clearSeasonBaselineCacheForTests,
  loadSeasonCategoryBaselines,
} from '@/server/players/matchStatlyZ';

type Query = { where: { season: { in: number[] } } };

const EMPTY_SEASON = 1990;

const rowsFor = ({ where }: Query) =>
  where.season.in
    .filter((season) => season !== EMPTY_SEASON)
    .flatMap((season) => [
      { season, statsJson: { goals: 1, tackles: 2 } },
      { season, statsJson: { goals: 3, tackles: 6 } },
    ]);

const queriedSeasons = () =>
  mocks.findMany.mock.calls.map(([query]) => (query as Query).where.season.in);

describe('loadSeasonCategoryBaselines', () => {
  beforeEach(() => {
    clearSeasonBaselineCacheForTests();
    mocks.findMany.mockReset();
    mocks.findMany.mockImplementation(async (query: Query) => rowsFor(query));
  });

  it('makes one query for callers that ask at the same time', async () => {
    const [first, second] = await Promise.all([
      loadSeasonCategoryBaselines([2025, 2024]),
      loadSeasonCategoryBaselines([2025, 2024]),
    ]);

    expect(mocks.findMany).toHaveBeenCalledTimes(1);
    expect([...first.keys()].sort()).toEqual([2024, 2025]);
    expect(second).toEqual(first);
  });

  it('does not repeat a season that another caller is loading', async () => {
    const [first, second] = await Promise.all([
      loadSeasonCategoryBaselines([2024, 2025]),
      loadSeasonCategoryBaselines([2025, 2026]),
    ]);

    expect(queriedSeasons()).toEqual([[2024, 2025], [2026]]);
    expect([...first.keys()].sort()).toEqual([2024, 2025]);
    expect([...second.keys()].sort()).toEqual([2025, 2026]);
  });

  it('fails every waiting caller, then queries again on the next call', async () => {
    mocks.findMany.mockRejectedValueOnce(new Error('database unavailable'));

    const results = await Promise.allSettled([
      loadSeasonCategoryBaselines([2025]),
      loadSeasonCategoryBaselines([2025]),
    ]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(mocks.findMany).toHaveBeenCalledTimes(1);

    const retried = await loadSeasonCategoryBaselines([2025]);
    expect(retried.has(2025)).toBe(true);
    expect(mocks.findMany).toHaveBeenCalledTimes(2);
  });

  it('leaves out a season with no rows and asks for it again, but keeps the others', async () => {
    const first = await loadSeasonCategoryBaselines([EMPTY_SEASON, 2025]);
    expect([...first.keys()]).toEqual([2025]);

    await loadSeasonCategoryBaselines([EMPTY_SEASON, 2025]);
    expect(queriedSeasons()).toEqual([[EMPTY_SEASON, 2025], [EMPTY_SEASON]]);
  });
});
