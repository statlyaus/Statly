import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchApi } = vi.hoisted(() => ({ fetchApi: vi.fn() }));
vi.mock('@/lib/api', () => ({ fetchApi }));

import { loadAvailablePlayersHydration } from '@/contexts/draft/draftNormalize';

/** Answers like the players route: an offset page of the players nobody has picked yet. */
function serveDraftPool(size: number, afterRequest: (pool: string[], request: number) => void) {
  const pool = Array.from({ length: size }, (_, index) => `player-${index}`);
  fetchApi.mockImplementation(async (endpoint: string) => {
    const query = new URL(endpoint, 'https://statly.test/').searchParams;
    const page = Number(query.get('page'));
    const pageSize = Number(query.get('pageSize'));
    const skip = (page - 1) * pageSize;
    const data = {
      players: pool.slice(skip, skip + pageSize).map((id) => ({ id })),
      pagination: { hasMore: pool.length > skip + pageSize },
      statSeason: 2026,
      statSeasons: [2026, 2025],
    };
    afterRequest(pool, fetchApi.mock.calls.length);
    return { data };
  });
  return pool;
}

const requested = () => fetchApi.mock.calls.map(([endpoint]) => endpoint);

describe('loadAvailablePlayersHydration', () => {
  beforeEach(() => {
    fetchApi.mockReset();
  });

  it('keeps every undrafted player when a pick lands between requests', async () => {
    // The first request already returned player-0, so picking it shifts every later player up one.
    const pool = serveDraftPool(250, (players, request) => {
      if (request === 1) players.shift();
    });

    const hydration = await loadAvailablePlayersHydration({ draftId: 'draft-1' });

    expect(hydration.players.map((player) => player.id)).toEqual(pool);
  });

  it('paints the first 100 players, then loads the whole pool in one request', async () => {
    serveDraftPool(250, () => {});
    const onFirstPage = vi.fn();

    const hydration = await loadAvailablePlayersHydration({
      draftId: 'draft-1',
      statSeason: 2026,
      onFirstPage,
    });

    expect(requested()).toEqual([
      'drafts/draft-1/players?page=1&pageSize=100&statSeason=2026',
      'drafts/draft-1/players?page=1&pageSize=1000&statSeason=2026',
    ]);
    expect(onFirstPage).toHaveBeenCalledTimes(1);
    expect(onFirstPage.mock.calls[0]?.[0].players).toHaveLength(100);
    expect(hydration.players).toHaveLength(250);
    expect(hydration).toMatchObject({ statSeason: 2026, statSeasons: [2026, 2025] });
  });

  it('makes one request when the pool fits in the first page', async () => {
    serveDraftPool(100, () => {});

    const hydration = await loadAvailablePlayersHydration({ draftId: 'draft-1' });

    expect(requested()).toEqual(['drafts/draft-1/players?page=1&pageSize=100']);
    expect(hydration.players).toHaveLength(100);
  });

  it('keeps paging when the pool is larger than the largest page', async () => {
    const pool = serveDraftPool(1500, () => {});

    const hydration = await loadAvailablePlayersHydration({ draftId: 'draft-1' });

    expect(requested()).toHaveLength(3);
    expect(hydration.players.map((player) => player.id)).toEqual(pool);
  });
});
