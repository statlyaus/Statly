import { useCallback, useEffect, useState } from 'react';
import { isRecord } from './leagueTabPanelUtils';

export type OverviewWaiverClaim = {
  id: string;
  playerId: string;
  playerName: string;
  bidAmount?: number;
};

export type OverviewWaiversStatus = 'idle' | 'loading' | 'ready' | 'error';

/** The viewer's first three pending waiver claims, for the league overview. */
export function useOverviewWaiverClaims(leagueId: string, currentUserId: string | undefined) {
  const [overviewWaiverClaims, setOverviewWaiverClaims] = useState<OverviewWaiverClaim[]>([]);
  const [overviewWaiversStatus, setOverviewWaiversStatus] = useState<OverviewWaiversStatus>('idle');
  const [attempt, setAttempt] = useState(0);
  const retryOverviewWaivers = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    if (!currentUserId) return;

    const controller = new AbortController();

    async function loadOverviewWaivers() {
      setOverviewWaiversStatus('loading');

      try {
        const response = await fetch(
          `/api/leagues/${encodeURIComponent(leagueId)}/waivers?playersLimit=0&activityLimit=0`,
          { signal: controller.signal }
        );
        const payload = (await response.json().catch(() => null)) as unknown;

        // An answer with no claim list is a failed read, not a manager with no claims.
        if (!response.ok || !isRecord(payload) || !Array.isArray(payload.claims)) {
          throw new Error(`status ${response.status}`);
        }

        const playersIndex = isRecord(payload.playersIndex) ? payload.playersIndex : {};
        const pendingClaims = payload.claims
          .map((claim): OverviewWaiverClaim | null => {
            if (!isRecord(claim)) return null;
            const id = typeof claim.id === 'string' ? claim.id : null;
            const playerId = typeof claim.playerId === 'string' ? claim.playerId : null;
            const status = typeof claim.status === 'string' ? claim.status : 'PENDING';

            if (!id || !playerId || status !== 'PENDING') return null;

            const player = playersIndex[playerId];
            const playerName =
              isRecord(player) && typeof player.name === 'string'
                ? player.name
                : `Player ${playerId}`;

            return {
              id,
              playerId,
              playerName,
              bidAmount: typeof claim.bidAmount === 'number' ? claim.bidAmount : undefined,
            };
          })
          .filter((claim): claim is OverviewWaiverClaim => claim !== null)
          .slice(0, 3);

        if (!controller.signal.aborted) {
          setOverviewWaiverClaims(pendingClaims);
          setOverviewWaiversStatus('ready');
        }
      } catch {
        if (!controller.signal.aborted) {
          setOverviewWaiverClaims([]);
          setOverviewWaiversStatus('error');
        }
      }
    }

    void loadOverviewWaivers();

    return () => {
      controller.abort();
    };
  }, [attempt, currentUserId, leagueId]);

  return { overviewWaiverClaims, overviewWaiversStatus, retryOverviewWaivers };
}
