import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { authenticatedFetch } = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch }));

import { requestLeaguePlayers } from '@/components/league/players/leaguePlayersRequest';
import { leaguePlayersUrl } from '@/components/league/players/leaguePlayersUrl';

const signal = new AbortController().signal;
const ask = (statSeason?: number) => requestLeaguePlayers('l1', 'u1', { statSeason, signal });
const pageAsked = () =>
  document.head.insertAdjacentHTML(
    'beforeend',
    `<link rel="preload" as="fetch" crossorigin href="${leaguePlayersUrl('l1')}">`
  );

describe('requestLeaguePlayers', () => {
  const plainFetch = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', plainFetch);
    plainFetch.mockResolvedValue({ ok: true, from: 'page' });
    authenticatedFetch.mockResolvedValue({ ok: true, from: 'panel' });
  });
  afterEach(() => {
    document.head.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it("uses the page's request once, with no headers of its own", async () => {
    pageAsked();
    expect(await ask()).toMatchObject({ from: 'page' });
    expect(plainFetch).toHaveBeenCalledWith('/api/leagues/l1/players', { signal });
    expect(await ask()).toMatchObject({ from: 'panel' });
    expect(plainFetch).toHaveBeenCalledTimes(1);
  });

  it("asks again when the page's request was refused", async () => {
    pageAsked();
    plainFetch.mockResolvedValue({ ok: false, status: 401 });
    expect(await ask()).toMatchObject({ from: 'panel' });
  });

  it('does not show an old answer from a page that was left', async () => {
    pageAsked();
    vi.spyOn(performance, 'now').mockReturnValue(60_000);
    vi.spyOn(performance, 'getEntriesByName').mockReturnValue([
      { startTime: 100, duration: 300 } as PerformanceEntry,
    ]);
    expect(await ask()).toMatchObject({ from: 'panel' });
    expect(plainFetch).not.toHaveBeenCalled();
  });

  it('asks for itself for another season, or when the page did not ask', async () => {
    await ask();
    pageAsked();
    await ask(2024);
    expect(plainFetch).not.toHaveBeenCalled();
    expect(authenticatedFetch).toHaveBeenLastCalledWith(
      '/api/leagues/l1/players?statSeason=2024',
      { signal },
      'u1'
    );
  });
});
