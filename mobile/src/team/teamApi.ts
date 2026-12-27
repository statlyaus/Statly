import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { api } from '~/api/client';
import { useAuth } from '~/auth/AuthProvider';
import { homeQueryKey } from '~/league/LeagueProvider';
import { confirmHaptic } from '~/ui/Button';

import type { Assignment } from './teamModel';
import type { LineupAnswer, LineupSlot, SavedLineupAnswer } from './teamTypes';

const lineupPath = (leagueId: string, round: number | 'next') =>
  `/api/leagues/${encodeURIComponent(leagueId)}/lineups/${round}`;

export const teamQueryKey = (leagueId: string) => ['team', leagueId] as const;

/** `next` is the first round that can still change, or the current one when none can. */
export function useLineup(
  leagueId: string,
  round: number | 'next',
  enabled = true
): UseQueryResult<LineupAnswer> {
  const focused = useIsFocused();
  return useQuery({
    queryKey: [...teamQueryKey(leagueId), 'lineup', round],
    queryFn: ({ signal }) => api<LineupAnswer>(lineupPath(leagueId, round), { signal }),
    enabled,
    subscribed: focused,
  });
}

export interface LineupSave {
  round: number;
  players: readonly Assignment[];
  /** The saved lineup these changes started from. */
  base: readonly Assignment[];
}

const toPlacement = ({ playerId, slot, slotIndex }: Assignment) => ({ playerId, slot, slotIndex });

export function useSaveLineup(
  leagueId: string,
  shownRound: number | 'next',
  onSaved: (round: number) => void
) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: ({ round, players, base }: LineupSave) =>
      api<SavedLineupAnswer | null>(lineupPath(leagueId, round), {
        method: 'PATCH',
        body: {
          players: players.map(toPlacement),
          base: base.map(toPlacement),
        },
      }),
    onSuccess: async (saved, { round }) => {
      confirmHaptic();
      if (saved) {
        // Show what the server stored, not what was sent: it keeps locked players in place.
        queryClient.setQueryData<LineupAnswer>(
          [...teamQueryKey(leagueId), 'lineup', shownRound],
          (current) =>
            current && {
              ...current,
              savedRound: round,
              carriedFromRound: null,
              defaultSource: null,
              players: saved.players.map((player) => ({
                ...player,
                slot: player.slot as LineupSlot,
              })),
            }
        );
      }
      onSaved(round);
      void queryClient.invalidateQueries({ queryKey: ['matchup', leagueId] });
      void queryClient.invalidateQueries({ queryKey: homeQueryKey(user?.uid) });
      await queryClient.invalidateQueries({ queryKey: teamQueryKey(leagueId) });
    },
    // A refusal usually means a player locked or left the squad since the page loaded.
    onError: () => void queryClient.invalidateQueries({ queryKey: teamQueryKey(leagueId) }),
  });
}
