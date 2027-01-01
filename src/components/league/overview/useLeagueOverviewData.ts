import { useCallback, useEffect, useRef, useState } from 'react';

import { useLiveRefresh } from '@/components/league/matchups/useLiveRefresh';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

import {
  parseRoundSnapshot,
  type LeagueOverviewSnapshot,
  type SnapshotState,
} from './overviewSnapshot';

// Page data that has been shown. Opening the tab again shows it at once, then reads fresh data.
const shownOverviews = new WeakSet<LeagueOverviewSnapshot>();

interface LeagueOverviewDataOptions {
  leagueId: string;
  currentUserId: string | undefined;
  currentMemberId: string | undefined;
  initialOverview: LeagueOverviewSnapshot | null;
  /** A round is being played, so its scores refresh. */
  standingsLive: boolean;
  /** The round has started since the page opened, and the ladder does not know yet. */
  onRoundStart?: () => void;
}

/** The viewer's round: what came with the page first, the API after that. */
export function useLeagueOverviewData({
  leagueId,
  currentUserId,
  currentMemberId,
  initialOverview,
  standingsLive,
  onRoundStart,
}: LeagueOverviewDataOptions) {
  const [state, setState] = useState<SnapshotState>(() =>
    initialOverview ? { status: 'ready', snapshot: initialOverview.round } : { status: 'loading' }
  );
  // Only the latest request may update the page.
  const latestRequestRef = useRef(0);

  /** A background refresh keeps what is on screen while it loads and if it fails. */
  const load = useCallback(
    ({ background = false }: { background?: boolean } = {}) => {
      const requestId = ++latestRequestRef.current;
      const isLatest = () => requestId === latestRequestRef.current;
      const showRound = (snapshot: ReturnType<typeof parseRoundSnapshot>) => {
        if (!isLatest() || (background && !snapshot)) return;
        setState(snapshot ? { status: 'ready', snapshot } : { status: 'failed', retrying: false });
      };
      authenticatedFetch(`/api/leagues/${encodeURIComponent(leagueId)}/matchups`, {}, currentUserId)
        .then(async (response) => {
          const payload = (await response.json().catch(() => null)) as unknown;
          showRound(response.ok ? parseRoundSnapshot(payload, currentMemberId) : null);
        })
        .catch(() => showRound(null));
    },
    [leagueId, currentUserId, currentMemberId]
  );
  const retry = useCallback(() => {
    setState((current) => (current.status === 'failed' ? { ...current, retrying: true } : current));
    load();
  }, [load]);

  useEffect(() => {
    // Whatever was asked for before belongs to another league or coach.
    latestRequestRef.current += 1;
    if (!currentUserId) {
      setState({ status: 'signed-out' });
      return;
    }
    if (initialOverview && !shownOverviews.has(initialOverview)) {
      shownOverviews.add(initialOverview);
      setState({ status: 'ready', snapshot: initialOverview.round });
      return;
    }
    if (!initialOverview) setState({ status: 'loading' });
    load();
  }, [currentUserId, initialOverview, load]);

  const isLive =
    standingsLive || (state.status === 'ready' && state.snapshot.matchup?.status === 'LIVE');
  // A page opened before the round starts turns live by itself; nothing is requested until then.
  // A bye stays SCHEDULED for good.
  const matchup = state.status === 'ready' ? state.snapshot.matchup : null;
  const startsAt = matchup?.status === 'SCHEDULED' && !matchup.byeMember ? matchup.startsAt : null;
  useLiveRefresh((isLive || startsAt !== null) && Boolean(currentUserId), () => {
    if (isLive || (startsAt !== null && Date.now() >= Date.parse(startsAt))) {
      load({ background: true });
      if (!standingsLive) onRoundStart?.();
    }
  });

  return { state, retry };
}
