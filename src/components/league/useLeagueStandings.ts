import { useCallback, useEffect, useRef, useState } from 'react';

import { useLiveRefresh } from '@/components/league/matchups/useLiveRefresh';
import type { StandingsData } from '@/components/league/standings/standingsFormat';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

import type { TabType } from './leagueTabModel';
import { SELF_LOADING_TABS } from './useLeagueTabs';

const LOAD_ERROR = 'Standings did not load. Try again in a few minutes.';

export interface LeagueStandings {
  data: StandingsData | null;
  /** Why there are no standings to show. */
  message: string | null;
  refresh: () => void;
  /** Clears the message and asks again. */
  retry: () => void;
}

/** Page data already shown once. Back brings a page's old data again, so it is checked then. */
const shown = new WeakSet<StandingsData>();

interface Loaded {
  leagueId: string;
  data: StandingsData | null;
  message: string | null;
}

/**
 * The league's ladder and scores for the league header, Overview and Standings. The page brings them
 * when it loads; the API answers when it could not, when a tab opens without a new page, and each
 * minute while a round is live. A read that fails keeps what is on screen.
 */
export function useLeagueStandings({
  leagueId,
  currentUserId,
  activeTab,
  initialStandings,
}: {
  leagueId: string;
  currentUserId: string | undefined;
  activeTab: TabType;
  initialStandings: StandingsData | null;
}): LeagueStandings {
  const [loaded, setLoaded] = useState<Loaded>({
    leagueId,
    data: initialStandings,
    message: null,
  });
  // Only the latest request may update the page, so a slow one cannot bring back older scores.
  const latestRequestRef = useRef(0);
  const openTabRef = useRef(activeTab);

  const refresh = useCallback(async () => {
    const requestId = ++latestRequestRef.current;
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/standings`,
        {},
        currentUserId
      );
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: StandingsData;
        error?: string;
      } | null;
      const data = payload?.data;
      if (!response.ok || !payload?.success || !Array.isArray(data?.teams)) {
        throw new Error(payload?.error ?? LOAD_ERROR);
      }
      if (requestId === latestRequestRef.current) setLoaded({ leagueId, data, message: null });
    } catch (error) {
      if (requestId !== latestRequestRef.current) return;
      const message = error instanceof Error ? error.message : LOAD_ERROR;
      setLoaded((current) =>
        current.data && current.leagueId === leagueId ? current : { leagueId, data: null, message }
      );
    }
  }, [leagueId, currentUserId]);

  useEffect(() => {
    // Whatever was asked for before belongs to another league or coach, or is older than this.
    latestRequestRef.current += 1;
    if (!currentUserId) return;
    if (initialStandings && !shown.has(initialStandings)) {
      shown.add(initialStandings);
      setLoaded({ leagueId, data: initialStandings, message: null });
      return;
    }
    void refresh();
  }, [currentUserId, initialStandings, leagueId, refresh]);

  useEffect(() => {
    if (openTabRef.current === activeTab) return;
    openTabRef.current = activeTab;
    if (currentUserId && SELF_LOADING_TABS.has(activeTab)) void refresh();
  }, [activeTab, currentUserId, refresh]);

  const isCurrent = loaded.leagueId === leagueId;
  const data = isCurrent ? loaded.data : null;
  useLiveRefresh(Boolean(data?.liveRound && currentUserId), () => void refresh());

  const retry = useCallback(() => {
    setLoaded((current) => ({ ...current, message: null }));
    void refresh();
  }, [refresh]);

  return { data, message: isCurrent ? loaded.message : null, refresh, retry };
}
