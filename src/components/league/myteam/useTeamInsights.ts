'use client';

import { useEffect, useState } from 'react';

import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { TeamInsights } from '@/server/leagues/teamInsights';

/**
 * A team's recent results and category ranks. Asked for after the lineup, which never waits for them;
 * the page leaves them out if they do not arrive.
 */
export function useTeamInsights({
  leagueId,
  memberId,
  currentUserId,
}: {
  leagueId: string;
  memberId: string | undefined;
  currentUserId?: string;
}): TeamInsights | null {
  const [loaded, setLoaded] = useState<{ memberId: string; insights: TeamInsights } | null>(null);
  useEffect(() => {
    if (!memberId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await authenticatedFetch(
          `/api/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(memberId)}/insights`,
          { signal: controller.signal },
          currentUserId
        );
        const payload = (await response.json()) as { success?: boolean; data?: TeamInsights };
        if (response.ok && payload.data?.form && !controller.signal.aborted) {
          setLoaded({ memberId, insights: payload.data });
        }
      } catch {
        // Extra detail only: the page is complete without it.
      }
    })();
    return () => controller.abort();
  }, [currentUserId, leagueId, memberId]);
  return loaded && loaded.memberId === memberId ? loaded.insights : null;
}
