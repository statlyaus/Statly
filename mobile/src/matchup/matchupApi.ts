import { useQuery, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';

import { api } from '~/api/client';

import { roundUnderWay } from './matchupModel';
import type { MatchupAnswer } from './matchupTypes';

/** The site refreshes live scores at the same pace. */
const LIVE_REFRESH_MS = 60_000;

/** Which matchup to show. No round is the current one, and no matchup is the coach's own. */
export interface MatchupChoice {
  round: number | null;
  matchupId: string | null;
}

/**
 * Scores have no realtime event, so a round under way is asked for every minute while the tab is in
 * front. The query client stops it when the app goes to the background.
 */
export function useMatchup(
  leagueId: string,
  { round, matchupId }: MatchupChoice,
  enabled: UseQueryOptions<MatchupAnswer>['enabled'] = true
): UseQueryResult<MatchupAnswer> {
  const focused = useIsFocused();
  const search = new URLSearchParams();
  if (round !== null) search.set('round', String(round));
  if (matchupId !== null) search.set('matchup', matchupId);
  const asked = search.toString();
  return useQuery({
    queryKey: ['matchup', leagueId, round, matchupId],
    queryFn: ({ signal }) =>
      api<MatchupAnswer>(
        `/api/leagues/${encodeURIComponent(leagueId)}/matchups${asked ? `?${asked}` : ''}`,
        { signal }
      ),
    enabled,
    subscribed: focused,
    refetchInterval: ({ state }) =>
      state.data && roundUnderWay(state.data, new Date()) ? LIVE_REFRESH_MS : false,
  });
}
