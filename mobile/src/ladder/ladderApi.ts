import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { api } from '~/api/client';
import { useAuth } from '~/auth/AuthProvider';
import { confirmHaptic } from '~/ui/Button';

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

/** POST /api/leagues/[id]/actions/[userId]. The player leaves the squad now and goes on waivers. */
export function useDropPlayer(leagueId: string) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: ({ playerId }: { playerId: string; name: string }) =>
      api<unknown>(`${leaguePath(leagueId)}/actions/${encodeURIComponent(user?.uid ?? '')}`, {
        method: 'POST',
        body: { actionType: 'DROP_PLAYER', details: { playerId } },
      }),
    onSuccess: confirmHaptic,
    // A drop moves the squad, the lineup, the player pool, waivers and home at once, and a lost
    // answer may still be a drop that went through, so every page reads again either way.
    onSettled: () => queryClient.invalidateQueries(),
  });
}
