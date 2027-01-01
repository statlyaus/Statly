import { authenticatedFetch } from '@/lib/authenticatedFetch';

import { leaguePlayersUrl } from './leaguePlayersUrl';

const FRESH_FOR_MS = 10_000;

/** Whether the page's HTML already asked for these players just now. True once per page. */
function takePageRequest(url: string): boolean {
  const link = document.querySelector<HTMLLinkElement>(`link[rel="preload"][href="${url}"]`);
  if (!link || link.dataset.used) return false;
  link.dataset.used = 'true';
  // A page left before its panel opened keeps the answer, which a later visit must not show. An
  // answer still on its way has no entry yet.
  const answer = performance.getEntriesByName(new URL(url, window.location.href).href).at(-1);
  return !answer || performance.now() - answer.startTime - answer.duration < FRESH_FOR_MS;
}

export async function requestLeaguePlayers(
  leagueId: string,
  userId: string,
  { statSeason, signal }: { statSeason?: number | null; signal: AbortSignal }
): Promise<Response> {
  const url = leaguePlayersUrl(leagueId);
  if (typeof statSeason !== 'number' && takePageRequest(url)) {
    // No sign-in header of its own: some browsers reuse the page's request only for one with the
    // same headers, and would otherwise download the players twice.
    const response = await fetch(url, { signal });
    if (response.ok) return response;
  }
  const season = typeof statSeason === 'number' ? `?statSeason=${statSeason}` : '';
  return authenticatedFetch(`${url}${season}`, { signal }, userId);
}
