import { useCallback, useEffect, useRef, useState } from 'react';

import type { MatchupModel, MatchupReadModel } from '@/components/league/matchups/matchupTypes';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

/**
 * One matchup's categories, asked for once it is opened and again whenever `version` changes, which
 * is each new set of scores while it is live. A read that fails keeps the numbers on screen.
 */
export function useMatchupCategories({
  leagueId,
  round,
  matchupId,
  currentUserId,
  isOpen,
  version,
}: {
  leagueId: string;
  round: number;
  matchupId: string | undefined;
  currentUserId: string | undefined;
  isOpen: boolean;
  version: unknown;
}): { matchup: MatchupModel | null; failed: boolean; retry: () => void } {
  const [matchup, setMatchup] = useState<MatchupModel | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loadedVersionRef = useRef<unknown>(null);

  useEffect(() => {
    if (!isOpen || !matchupId || loadedVersionRef.current === version) return;
    let isCurrent = true;
    const load = async () => {
      try {
        const query = new URLSearchParams({ round: String(round), matchup: matchupId });
        const response = await authenticatedFetch(
          `/api/leagues/${encodeURIComponent(leagueId)}/matchups?${query}`,
          {},
          currentUserId
        );
        const payload = (await response.json()) as { data?: MatchupReadModel };
        const found = payload.data?.matchups?.find(({ id }) => id === matchupId);
        if (!response.ok || !found) throw new Error('The matchup did not load');
        if (!isCurrent) return;
        loadedVersionRef.current = version;
        setMatchup(found);
        setFailed(false);
      } catch {
        if (isCurrent) setFailed(true);
      }
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, [attempt, currentUserId, isOpen, leagueId, matchupId, round, version]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((count) => count + 1);
  }, []);

  return { matchup, failed: failed && !matchup, retry };
}
