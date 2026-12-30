import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { api } from '~/api/client';

import type { MemberAnswer, StandingsAnswer, TeamRosterAnswer } from './ladderTypes';

const leaguePath = (leagueId: string) => `/api/leagues/${encodeURIComponent(leagueId)}`;

export function useStandings(leagueId: string | undefined): UseQueryResult<StandingsAnswer> {
  return useQuery({
    queryKey: ['ladder', leagueId, 'standings'],
    queryFn: ({ signal }) => api<StandingsAnswer>(`${leaguePath(leagueId!)}/standings`, { signal }),
    enabled: leagueId !== undefined,
  });
}

/** Who runs the league. The standings carry everything else about a team. */
export function useMembers(leagueId: string | undefined): UseQueryResult<MemberAnswer[]> {
  return useQuery({
    queryKey: ['ladder', leagueId, 'members'],
    queryFn: ({ signal }) => api<MemberAnswer[]>(`${leaguePath(leagueId!)}/members`, { signal }),
    enabled: leagueId !== undefined,
  });
}

export function useTeamRoster(
  leagueId: string | undefined,
  memberId: string
): UseQueryResult<TeamRosterAnswer> {
  return useQuery({
    queryKey: ['ladder', leagueId, 'roster', memberId],
    queryFn: ({ signal }) =>
      api<TeamRosterAnswer>(`${leaguePath(leagueId!)}/teams/${encodeURIComponent(memberId)}`, {
        signal,
      }),
    enabled: leagueId !== undefined,
  });
}
