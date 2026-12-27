import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ queryRaw: vi.fn() }));

vi.mock('@/lib/prisma', () => {
  const prisma = { $queryRaw: mocks.queryRaw };
  return { default: prisma, prisma };
});

import {
  clearSeasonBaselineCacheForTests,
  loadSeasonCategoryBaselines,
} from '@/server/players/matchStatlyZ';

const EMPTY_SEASON = 1990;

// The template's values: the picked stats, then the seasons. The query itself runs against a real
// database in tests/integration/postgresAppReaders.test.ts.
type QueryCall = [sql: TemplateStringsArray, stats: unknown, seasons: number[]];

const rowsFor = (...[, , seasons]: QueryCall) =>
  seasons
    .filter((season) => season !== EMPTY_SEASON)
    .flatMap((season) => [
      { season, stats: [1, 2] },
      { season, stats: [3, 6] },
    ]);

const queriedSeasons = () => mocks.queryRaw.mock.calls.map((call) => (call as QueryCall)[2]);

describe('loadSeasonCategoryBaselines', () => {
  beforeEach(() => {
    clearSeasonBaselineCacheForTests();
    mocks.queryRaw.mockReset();
    mocks.queryRaw.mockImplementation(async (...call: QueryCall) => rowsFor(...call));
  });

  it('makes one query for callers that ask at the same time', async () => {
    const [first, second] = await Promise.all([
      loadSeasonCategoryBaselines([2025, 2024]),
      loadSeasonCategoryBaselines([2025, 2024]),
    ]);

    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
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
    mocks.queryRaw.mockRejectedValueOnce(new Error('database unavailable'));

    const results = await Promise.allSettled([
      loadSeasonCategoryBaselines([2025]),
      loadSeasonCategoryBaselines([2025]),
    ]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);

    const retried = await loadSeasonCategoryBaselines([2025]);
    expect(retried.has(2025)).toBe(true);
    expect(mocks.queryRaw).toHaveBeenCalledTimes(2);
  });

  it('leaves out a season with no rows and asks for it again, but keeps the others', async () => {
    const first = await loadSeasonCategoryBaselines([EMPTY_SEASON, 2025]);
    expect([...first.keys()]).toEqual([2025]);

    await loadSeasonCategoryBaselines([EMPTY_SEASON, 2025]);
    expect(queriedSeasons()).toEqual([[EMPTY_SEASON, 2025], [EMPTY_SEASON]]);
  });
});
