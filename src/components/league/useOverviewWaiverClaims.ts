import { useCallback, useEffect, useState } from 'react';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { isRecord } from './leagueTabPanelUtils';

export type OverviewWaiverClaim = {
  id: string;
  playerName: string;
  bidAmount?: number;
};

export type OverviewWaiversStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * The viewer's first three pending waiver claims, for the league overview. Read each time `enabled`
 * turns on, so a claim lodged or cancelled on another tab shows on return. The last claims stay up
 * meanwhile, because on a phone the waiver card moves when they go.
 */
export function useOverviewWaiverClaims(
  leagueId: string,
  currentUserId: string | undefined,
  enabled: boolean
) {
  const [overviewWaiverClaims, setOverviewWaiverClaims] = useState<OverviewWaiverClaim[]>([]);
  const [overviewWaiversStatus, setOverviewWaiversStatus] = useState<OverviewWaiversStatus>('idle');
  /** The member's balance in a FAAB league; undefined in any other, and until it is read. */
  const [overviewFaabRemaining, setOverviewFaabRemaining] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const retryOverviewWaivers = useCallback(() => setAttempt((current) => current + 1), []);

  // Runs before the read below, so another league's or account's claims never stay up.
  useEffect(() => {
    setOverviewWaiverClaims([]);
    setOverviewFaabRemaining(undefined);
    setOverviewWaiversStatus('idle');
  }, [currentUserId, leagueId]);

  useEffect(() => {
    if (!enabled || !currentUserId) return;

    const controller = new AbortController();

    async function loadOverviewWaivers() {
      setOverviewWaiversStatus((current) => (current === 'ready' ? current : 'loading'));

      try {
        const response = await authenticatedFetch(
          `/api/leagues/${encodeURIComponent(leagueId)}/waivers?playersLimit=0&activityLimit=0`,
          { signal: controller.signal },
          currentUserId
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
              playerName,
              bidAmount: typeof claim.bidAmount === 'number' ? claim.bidAmount : undefined,
            };
          })
          .filter((claim): claim is OverviewWaiverClaim => claim !== null)
          .slice(0, 3);

        if (!controller.signal.aborted) {
          setOverviewWaiverClaims(pendingClaims);
          setOverviewFaabRemaining(
            typeof payload.remainingFAAB === 'number' ? payload.remainingFAAB : undefined
          );
          setOverviewWaiversStatus('ready');
        }
      } catch {
        if (!controller.signal.aborted) {
          setOverviewWaiverClaims([]);
          setOverviewFaabRemaining(undefined);
          setOverviewWaiversStatus('error');
        }
      }
    }

    void loadOverviewWaivers();

    return () => {
      controller.abort();
    };
  }, [attempt, currentUserId, enabled, leagueId]);

  return {
    overviewWaiverClaims,
    overviewWaiversStatus,
    overviewFaabRemaining,
    retryOverviewWaivers,
  };
}
