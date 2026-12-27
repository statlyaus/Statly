import { type QueryClient, useQueryClient } from '@tanstack/react-query';

import { api } from '~/api/client';

import type { AvailabilityFilter } from './playersModel';
import type {
  LeaguePlayerDetail,
  LeaguePlayersPage,
  PlayerMatch,
  RosterAddAnswer,
  RosterDropAnswer,
} from './playersTypes';

export interface PlayerFilters {
  search: string;
  position: string | null;
  availability: AvailabilityFilter;
  /** `value`, `name` or a category the league scores. */
  sort: string;
}

const league = (leagueId: string) => `/api/leagues/${encodeURIComponent(leagueId)}`;

export const playerKeys = {
  list: (leagueId: string, filters: PlayerFilters) =>
    ['players', leagueId, 'list', filters] as const,
  detail: (leagueId: string, playerId: string) =>
    ['players', leagueId, 'detail', playerId] as const,
  matches: (leagueId: string, playerId: string) =>
    ['players', leagueId, 'matches', playerId] as const,
};

export function fetchPlayers(
  leagueId: string,
  filters: PlayerFilters,
  offset: number,
  signal: AbortSignal
) {
  const query = new URLSearchParams({ sort: filters.sort, offset: String(offset) });
  if (filters.search) query.set('search', filters.search);
  if (filters.position) query.set('position', filters.position);
  if (filters.availability !== 'all') query.set('availability', filters.availability);
  return api<LeaguePlayersPage>(`${league(leagueId)}/player-pool?${query}`, { signal });
}

export function fetchPlayer(leagueId: string, playerId: string, signal: AbortSignal) {
  return api<LeaguePlayerDetail>(`${league(leagueId)}/players/${encodeURIComponent(playerId)}`, {
    signal,
  });
}

export function fetchPlayerMatches(playerId: string, signal: AbortSignal) {
  return api<PlayerMatch[]>(`/api/players/${encodeURIComponent(playerId)}/matches`, { signal });
}

export function addPlayer(leagueId: string, playerId: string, dropPlayerId: string | null) {
  return api<RosterAddAnswer>(`${league(leagueId)}/roster/add`, {
    method: 'POST',
    body: { playerId, ...(dropPlayerId ? { dropPlayerId } : {}) },
  });
}

export function dropPlayer(leagueId: string, userId: string, playerId: string) {
  return api<RosterDropAnswer>(`${league(leagueId)}/actions/${encodeURIComponent(userId)}`, {
    method: 'POST',
    body: { actionType: 'DROP_PLAYER', details: { playerId } },
  });
}

/**
 * A player changed hands, or is about to. Who has them shows on nearly every page of the league, so
 * everything loaded for it is out of date.
 */
export function invalidateLeague(client: QueryClient, leagueId: string): Promise<void> {
  return client.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] === 'home' || queryKey.includes(leagueId),
  });
}

export function useInvalidateLeague(leagueId: string): () => Promise<void> {
  const client = useQueryClient();
  return () => invalidateLeague(client, leagueId);
}
