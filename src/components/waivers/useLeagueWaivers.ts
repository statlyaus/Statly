'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePageData } from '@/components/league/usePageData';
import { readRefusal } from '@/lib/readRefusal';
import { ACTIVITY_PAGE_SIZE, PLAYERS_PAGE_SIZE } from '@/components/waivers/waiverFirstQuery';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { FreeAgentCategoryDirection } from '@/lib/waivers/freeAgentOrder';
import type {
  ActivityFeedItem,
  PlayerOption,
  WaiverClaim,
  WaiverClaimChange,
  WaiverClaimSubmitResult,
  WaiverClaimUpdateResult,
  WaiverTeamCategoryProfile,
} from '@/components/waivers/waiverHelpers';
import type { LeagueWaiverClaim, LeagueRoster, LeagueActivityItem } from '@/types/waivers';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export interface LeagueWaiversProps {
  leagueId: string;
  currentUserId?: string | null;
  membersIndex?: Record<string, { userId: string; teamId?: string; teamName?: string }>;
  selectedCategories?: FantasyCategoryKey[];
  initialPlayerId?: string | null;
  /** The position the list opens on. */
  initialPosition?: string | null;
  timeZone?: string;
  /** The tab's first answer, read with the page. Without it the tab asks. */
  initialData?: WaiverBootstrapResponse | null;
}

/** 'list' means a move was saved but the player list on screen is from before it. */
type WaiverLoadSource = 'snapshot' | 'players' | 'list';

type SerializedLeagueRoster = Omit<LeagueRoster, 'createdAt' | 'updatedAt'> & {
  createdAt?: string;
  updatedAt?: string;
};

type SerializedLeagueActivityItem = Omit<LeagueActivityItem, 'timestamp'> & {
  timestamp?: string;
};

interface SerializedWaiverClaim {
  id: string;
  userId: string;
  teamId: string;
  playerId: string;
  dropPlayerId?: string;
  priority: number;
  status: 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'CANCELLED';
  createdAt: string;
  processedAt?: string;
  processingAt?: string;
  settlesAt?: string;
  bidAmount?: number;
  reason?: string;
}

export interface WaiverBootstrapResponse {
  claims?: SerializedWaiverClaim[];
  roster?: SerializedLeagueRoster | null;
  activity?: SerializedLeagueActivityItem[];
  remainingFAAB?: number;
  waiverPriority?: number;
  initialSettings?: {
    waiverSettings?: { faabBudget?: number; minimumBid?: number; system?: string };
  };
  availablePlayers?: PlayerOption[];
  playersIndex?: Record<string, PlayerOption>;
  selectedCategories?: FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>;
  teamCategoryProfile?: WaiverTeamCategoryProfile | null;
  nextPlayersCursor?: string | null;
  /** Counts over every free agent; present when players were asked for. */
  playerPool?: { total: number; poolSize: number; positions: string[] };
  activityNextCursor?: string | null;
  activityHasMore?: boolean;
  /** Present while adds and claims are closed: why, and when they open again. */
  closedReason?: string;
  error?: string;
}

function parseDate(value: Date | string | undefined, fallback = new Date()): Date {
  if (value instanceof Date) return value;
  if (typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? fallback : date;
  }
  return fallback;
}

function mapClaim(leagueId: string, claim: SerializedWaiverClaim): LeagueWaiverClaim {
  return {
    id: claim.id,
    leagueId,
    userId: claim.userId,
    teamId: claim.teamId,
    playerId: claim.playerId,
    dropPlayerId: claim.dropPlayerId,
    priority: claim.priority,
    status: claim.status,
    processingAt: claim.processingAt ? parseDate(claim.processingAt) : parseDate(claim.createdAt),
    processedAt: claim.processedAt ? parseDate(claim.processedAt) : undefined,
    settlesAt: claim.settlesAt ? parseDate(claim.settlesAt) : undefined,
    createdAt: parseDate(claim.createdAt),
    bidAmount: claim.bidAmount,
    reason: claim.reason,
  };
}

function mapRoster(roster: SerializedLeagueRoster | null | undefined): LeagueRoster | null {
  if (!roster) return null;

  return {
    ...roster,
    createdAt: parseDate(roster.createdAt),
    updatedAt: parseDate(roster.updatedAt),
  };
}

function mapActivity(item: SerializedLeagueActivityItem): LeagueActivityItem {
  return {
    ...item,
    timestamp: parseDate(item.timestamp),
  };
}

const toActivityPage = (data: WaiverBootstrapResponse): ActivityPage => ({
  items: Array.isArray(data.activity) ? data.activity.map(mapActivity) : [],
  nextCursor: data.activityNextCursor ?? null,
  hasMore: Boolean(data.activityHasMore),
});

interface ActivityPage {
  items: LeagueActivityItem[];
  /** Asks for the rows after the last one in `items`. */
  nextCursor: string | null;
  hasMore: boolean;
}

/** The server's order: newest first, then id. */
function compareActivity(a: LeagueActivityItem, b: LeagueActivityItem): number {
  return b.timestamp.getTime() - a.timestamp.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

/**
 * Joins a page of activity to the loaded rows, whether it is newer or older than they are, and never
 * leaves a gap between them: Load older could not fill it. `cursor` is what the page was asked for.
 */
function mergeActivity(
  loaded: ActivityPage,
  incoming: ActivityPage,
  cursor?: string | null
): ActivityPage {
  const newestLoaded = loaded.items[0];
  const oldestLoaded = loaded.items.at(-1);
  const newestIncoming = incoming.items[0];
  const oldestIncoming = incoming.items.at(-1);
  if (!newestLoaded || !oldestLoaded) return incoming;
  // Asked for before the feed started again, and it does not follow on from the rows there now.
  if (
    loaded.hasMore &&
    cursor !== loaded.nextCursor &&
    (!newestIncoming || compareActivity(newestIncoming, oldestLoaded) > 0)
  ) {
    return loaded;
  }
  if (!oldestIncoming) return { ...incoming, items: loaded.items };
  // More came in than one page holds: joining them would hide the rows in between.
  if (incoming.hasMore && compareActivity(oldestIncoming, newestLoaded) < 0) return incoming;

  const byId = new Map([...loaded.items, ...incoming.items].map((item) => [item.id, item]));
  const oldest = compareActivity(oldestLoaded, oldestIncoming) >= 0 ? loaded : incoming;
  return { ...oldest, items: [...byId.values()].sort(compareActivity) };
}

/** The waivers snapshot request; empty optional values are left out. */
function waiverSnapshotUrl(
  leagueId: string,
  params: {
    playersLimit: number;
    activityLimit: number;
    activityCursor?: string | null;
    playersCursor?: string | null;
    /** From waiverPlayersQuery: search, position and order. */
    playersQuery?: string;
    playerId?: string | null;
  }
): URL {
  const url = new URL(`/api/leagues/${leagueId}/waivers`, window.location.origin);
  url.searchParams.set('playersLimit', String(params.playersLimit));
  url.searchParams.set('activityLimit', String(params.activityLimit));
  const optional = {
    activityCursor: params.activityCursor,
    playersCursor: params.playersCursor,
    playerId: params.playerId,
    ...Object.fromEntries(new URLSearchParams(params.playersQuery)),
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value) url.searchParams.set(key, value);
  }
  return url;
}

export function useLeagueWaivers(props: LeagueWaiversProps, effectiveUserId: string | null) {
  const { leagueId, membersIndex, initialPlayerId } = props;
  // Counts as the first request, already answered.
  const first = usePageData(props.initialData);
  const answered = first ? 1 : 0;

  // Player paging state
  const [availablePlayers, setAvailablePlayers] = useState<PlayerOption[]>(
    first?.availablePlayers ?? []
  );
  const [playersIdx, setPlayersIdx] = useState<Record<string, PlayerOption>>(
    first?.playersIndex ?? {}
  );
  const [playersCursor, setPlayersCursor] = useState<string | null>(
    first?.nextPlayersCursor ?? null
  );
  const [hasMorePlayers, setHasMorePlayers] = useState(Boolean(first?.nextPlayersCursor));
  const [playerPool, setPlayerPool] = useState(first?.playerPool);
  const [loadingMorePlayers, setLoadingMorePlayers] = useState<boolean>(false);

  // League waiver state
  const [claims, setClaims] = useState<LeagueWaiverClaim[]>(() =>
    (first?.claims ?? []).map((claim) => mapClaim(leagueId, claim))
  );
  // The row each claim made here was for, by claim id: the server may store it under another
  // player id, and the claim is not in `claims` until a refresh brings it.
  const [claimedRows, setClaimedRows] = useState<Record<string, string>>({});
  const [selectedCategories, setSelectedCategories] = useState<FantasyCategoryKey[]>(
    first?.selectedCategories ?? props.selectedCategories ?? []
  );
  const [categoryDirections, setCategoryDirections] = useState<
    Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>> | undefined
  >(first?.categoryDirections);
  const [teamCategoryProfile, setTeamCategoryProfile] = useState<
    WaiverTeamCategoryProfile | null | undefined
  >(first?.teamCategoryProfile);
  const [roster, setRoster] = useState<LeagueRoster | null>(() => mapRoster(first?.roster));
  const [settings, setSettings] = useState(first?.initialSettings);
  const [remainingFAAB, setRemainingFAAB] = useState(first?.remainingFAAB);
  const [waiverPriority, setWaiverPriority] = useState(first?.waiverPriority);
  const [waiverLoadErrors, setWaiverLoadErrors] = useState<
    Partial<Record<WaiverLoadSource, string>>
  >({});
  const waiverLoadError = useMemo(
    () => Object.values(waiverLoadErrors)[0] ?? null,
    [waiverLoadErrors]
  );
  const [snapshotLoaded, setSnapshotLoaded] = useState(first !== null);
  const [retryingWaiverSnapshot, setRetryingWaiverSnapshot] = useState(false);
  const [closedReason, setClosedReason] = useState<string | null>(first?.closedReason ?? null);

  // Activity paging state
  const [activityPage, setActivityPage] = useState(() => toActivityPage(first ?? {}));
  const activityLoaded = useRef(first !== null);
  const [loadingMoreActivity, setLoadingMoreActivity] = useState<boolean>(false);

  // Player search, position and order, as one query. `wanted` is what the controls say; `shown` is
  // what the list on screen holds, which stays behind while a search runs and after one fails.
  const [playersQuery, setPlayersQueryState] = useState('');
  const [playersSearchStatus, setPlayersSearchStatus] = useState<'idle' | 'searching' | 'failed'>(
    'idle'
  );
  const [playersSearchAttempt, setPlayersSearchAttempt] = useState(0);
  const wantedPlayersQuery = useRef('');
  const shownPlayersQuery = useRef('');
  const playersQueryRunning = useRef(false);
  const lastPlayerRequest = useRef(answered);
  const shownPlayerRequest = useRef(answered);
  // Requests are numbered as they are sent, so an answer read before a newer one, or before a saved
  // move, never puts the coach's old claims and balance back.
  const lastRequest = useRef(answered);
  const shownRequest = useRef(answered);
  const lastRequestBeforeSave = useRef(0);
  const markSaved = useCallback(() => {
    shownRequest.current = lastRequest.current;
    lastRequestBeforeSave.current = lastRequest.current;
  }, []);
  const setPlayersQuery = useCallback((query: string) => {
    wantedPlayersQuery.current = query;
    setPlayersQueryState(query);
  }, []);
  const retryPlayersSearch = useCallback(
    () => setPlayersSearchAttempt((attempt) => attempt + 1),
    []
  );

  const loadWaiverSnapshot = useCallback(
    async ({
      signal,
      includePlayers = false,
      appendPlayers = false,
      includeActivity = true,
      cursor,
      playersCursor: nextPlayersCursorParam,
      playersQuery,
    }: {
      signal?: AbortSignal;
      includePlayers?: boolean;
      appendPlayers?: boolean;
      /** Applied to every available player, not only the loaded pages. */
      playersQuery?: string;
      /** False leaves the loaded activity alone, once there is some. */
      includeActivity?: boolean;
      /** Where to read activity from; the newest rows when left out. */
      cursor?: string | null;
      playersCursor?: string | null;
    } = {}) => {
      const request = ++lastRequest.current;
      const replacesPlayers = includePlayers && !appendPlayers;
      const playerRequest = replacesPlayers ? ++lastPlayerRequest.current : 0;
      const pagedList = shownPlayerRequest.current;
      const wantsActivity = includeActivity || !activityLoaded.current;

      const url = waiverSnapshotUrl(leagueId, {
        playersLimit: includePlayers ? PLAYERS_PAGE_SIZE : 0,
        activityLimit: wantsActivity ? ACTIVITY_PAGE_SIZE : 0,
        activityCursor: cursor,
        playersCursor: nextPlayersCursorParam,
        playersQuery,
        // The player page's "Waiver claim" link: the first page includes him even when he is
        // beyond it, so the claim form can select him.
        playerId: includePlayers && !nextPlayersCursorParam ? initialPlayerId : null,
      });

      // A refused sign-in is refreshed once, then raises the app-wide "sign in again" prompt.
      const response = await authenticatedFetch(url.toString(), { signal, cache: 'no-store' });
      const data = (await response.json().catch(() => ({}))) as WaiverBootstrapResponse;
      const playersMissing = includePlayers && !Array.isArray(data.availablePlayers);
      if (!response.ok || playersMissing) {
        console.error('Waiver data request failed', { status: response.status, playersMissing });
        throw new Error(data.error || 'Waivers did not load. Try again in a moment.');
      }
      // The search moved on while this answer was being read.
      if (signal?.aborted) return;

      if (request > shownRequest.current) {
        shownRequest.current = request;
        if (Array.isArray(data.claims)) {
          setClaims(data.claims.map((claim) => mapClaim(leagueId, claim)));
        }
        setClosedReason(data.closedReason ?? null);
        setRoster(mapRoster(data.roster));
        setRemainingFAAB(typeof data.remainingFAAB === 'number' ? data.remainingFAAB : undefined);
        setWaiverPriority(
          typeof data.waiverPriority === 'number' ? data.waiverPriority : undefined
        );
      }
      if (wantsActivity) {
        const incoming = toActivityPage(data);
        activityLoaded.current = true;
        setActivityPage((prev) => mergeActivity(prev, incoming, cursor));
      }
      if (data.initialSettings) {
        setSettings(data.initialSettings);
      }
      if (Array.isArray(data.selectedCategories)) {
        setSelectedCategories(data.selectedCategories);
      }
      if (data.categoryDirections) {
        setCategoryDirections(data.categoryDirections);
      }
      if (data.teamCategoryProfile !== undefined) {
        setTeamCategoryProfile(data.teamCategoryProfile);
      }
      // A slower, older answer never replaces a newer list, and a page only joins the list it was
      // asked for.
      const playersAreCurrent = replacesPlayers
        ? playerRequest > shownPlayerRequest.current
        : pagedList === shownPlayerRequest.current;
      if (includePlayers && playersAreCurrent && Array.isArray(data.availablePlayers)) {
        if (replacesPlayers) {
          shownPlayerRequest.current = playerRequest;
          shownPlayersQuery.current = playersQuery ?? '';
          if (shownPlayersQuery.current === wantedPlayersQuery.current) {
            setPlayersSearchStatus('idle');
          } else if (!playersQueryRunning.current) {
            // The controls moved on while a refresh was running: ask again for what they say now.
            setPlayersSearchAttempt((attempt) => attempt + 1);
          }
        }
        setAvailablePlayers((prev) => {
          if (!appendPlayers) return data.availablePlayers ?? [];

          const seen = new Set(prev.map((player) => player.id));
          const merged = [...prev];
          for (const player of data.availablePlayers ?? []) {
            if (!seen.has(player.id)) merged.push(player);
          }
          return merged;
        });
        setPlayersCursor(data.nextPlayersCursor ?? null);
        setHasMorePlayers(Boolean(data.nextPlayersCursor));
        setPlayerPool(data.playerPool);
      }
      if (data.playersIndex) {
        const incoming = Object.entries(data.playersIndex);
        setPlayersIdx((prev) => {
          const next = { ...prev };
          // An answer without players names them only: it must not erase the stats already loaded.
          for (const [id, player] of incoming) {
            next[id] = player.stats ? player : { ...prev[id], ...player };
          }
          return next;
        });
      }
      setSnapshotLoaded(true);
      setWaiverLoadErrors((prev) => {
        const next = { ...prev };
        delete next.snapshot;
        if (includePlayers) delete next.players;
        if (replacesPlayers && request > lastRequestBeforeSave.current) delete next.list;
        return next;
      });
    },
    [initialPlayerId, leagueId]
  );

  // Search, position and order run on the server over every available player, debounced, so they
  // are not limited to the pages already loaded.
  useEffect(() => {
    if (!effectiveUserId) return;
    if (playersQuery === shownPlayersQuery.current) {
      setPlayersSearchStatus('idle');
      return;
    }
    setPlayersSearchStatus('searching');
    playersQueryRunning.current = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      loadWaiverSnapshot({
        signal: controller.signal,
        includePlayers: true,
        includeActivity: false,
        playersQuery,
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Waiver player search failed', error);
        setPlayersSearchStatus('failed');
      });
    }, 300);
    return () => {
      playersQueryRunning.current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [effectiveUserId, loadWaiverSnapshot, playersQuery, playersSearchAttempt]);

  // Claims resolve overnight and other managers' moves land without a click here, so
  // refresh the list whenever the tab comes back into view.
  useEffect(() => {
    if (!effectiveUserId || !leagueId) return;

    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible') return;
      loadWaiverSnapshot({ includePlayers: false }).catch((error: unknown) => {
        console.error('Waiver refresh failed', error);
      });
    };

    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [effectiveUserId, leagueId, loadWaiverSnapshot]);

  // The request the page already answered; asking about another player or league is a new one.
  const answeredRequest = useRef(first ? loadWaiverSnapshot : null);
  useEffect(() => {
    if (!effectiveUserId || answeredRequest.current === loadWaiverSnapshot) return;
    answeredRequest.current = null;

    const controller = new AbortController();

    const bootstrapWaivers = async () => {
      try {
        await loadWaiverSnapshot({
          signal: controller.signal,
          includePlayers: true,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        const detail = error instanceof Error ? error.message : 'Waiver data is unavailable';
        setWaiverLoadErrors((prev) => ({ ...prev, snapshot: detail }));
        console.error('Waiver data is unavailable', error);
      }
    };

    void bootstrapWaivers();

    return () => {
      controller.abort();
    };
  }, [effectiveUserId, loadWaiverSnapshot]);

  const handleLoadMoreActivity = useCallback(async () => {
    if (!activityPage.nextCursor || loadingMoreActivity) return;
    try {
      setLoadingMoreActivity(true);
      await loadWaiverSnapshot({
        includePlayers: false,
        cursor: activityPage.nextCursor,
      });
    } catch (err) {
      console.error('Load more activity error', err);
    } finally {
      setLoadingMoreActivity(false);
    }
  }, [activityPage.nextCursor, loadWaiverSnapshot, loadingMoreActivity]);

  const handleRetryWaiverSnapshot = useCallback(async () => {
    if (retryingWaiverSnapshot) return;

    try {
      setRetryingWaiverSnapshot(true);
      await loadWaiverSnapshot({
        includePlayers:
          availablePlayers.length === 0 ||
          Boolean(waiverLoadErrors.list || waiverLoadErrors.players),
        playersQuery: wantedPlayersQuery.current,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Waiver data is unavailable';
      setWaiverLoadErrors((prev) => ({ ...prev, snapshot: detail }));
      console.error('Waiver data retry failed', error);
    } finally {
      setRetryingWaiverSnapshot(false);
    }
  }, [
    availablePlayers.length,
    loadWaiverSnapshot,
    retryingWaiverSnapshot,
    waiverLoadErrors.list,
    waiverLoadErrors.players,
  ]);

  const rosterDropOptions = useMemo((): PlayerOption[] => {
    if (!roster?.playerIds?.length) return [];
    return roster.playerIds.map((id) => {
      const entry = playersIdx?.[id];
      return {
        id,
        name: entry?.name || `Player ${id}`,
        team: entry?.team,
        position: entry?.position,
        ...(typeof entry?.gamesPlayed === 'number' ? { gamesPlayed: entry.gamesPlayed } : {}),
        ...(entry?.stats ? { stats: entry.stats } : {}),
        ...(typeof entry?.statlyZScore === 'number' ? { statlyZScore: entry.statlyZScore } : {}),
        ...(entry?.statlyZBreakdown ? { statlyZBreakdown: entry.statlyZBreakdown } : {}),
      };
    });
  }, [roster, playersIdx]);

  // A pending claim puts the player on waivers. The loaded rows can be from before the claim.
  const shownPlayers = useMemo(() => {
    const claimed = new Set(
      claims.flatMap((claim) => (claim.status === 'PENDING' ? [claim.playerId] : []))
    );
    for (const [claimId, playerId] of Object.entries(claimedRows)) {
      const claim = claims.find((candidate) => candidate.id === claimId);
      if (!claim || claim.status === 'PENDING') claimed.add(playerId);
    }
    if (claimed.size === 0) return availablePlayers;
    return availablePlayers.map((player): PlayerOption =>
      claimed.has(player.id)
        ? { ...player, waiverOnly: true, waiverOnlyReason: 'PENDING_CLAIM' }
        : player
    );
  }, [availablePlayers, claimedRows, claims]);

  const mappedClaims: WaiverClaim[] = useMemo(() => {
    return claims.map((c) => ({
      id: c.id,
      playerId: c.playerId,
      playerName: playersIdx?.[c.playerId]?.name || `Player ${c.playerId}`,
      playerPosition: playersIdx?.[c.playerId]?.position || '',
      playerTeam: playersIdx?.[c.playerId]?.team || '',
      dropPlayerId: c.dropPlayerId,
      dropPlayerName: c.dropPlayerId
        ? playersIdx?.[c.dropPlayerId]?.name || `Player ${c.dropPlayerId}`
        : undefined,
      bidAmount: c.bidAmount,
      priority: c.priority,
      status:
        c.status === 'PENDING'
          ? 'pending'
          : c.status === 'SUCCESSFUL'
            ? 'successful'
            : c.status === 'CANCELLED'
              ? 'cancelled'
              : 'failed',
      submittedAt: c.createdAt,
      processedAt: c.processedAt,
      settlesAt: c.settlesAt,
      reason: c.reason,
      userId: c.userId,
      userName: 'You',
    }));
  }, [claims, playersIdx]);

  const pendingBids = useMemo(() => {
    return claims.reduce((sum, c) => {
      if (c.status === 'PENDING' && typeof c.bidAmount === 'number') return sum + c.bidAmount;
      return sum;
    }, 0);
  }, [claims]);

  const pendingClaimsCount = useMemo(() => {
    return claims.reduce((count, c) => (c.status === 'PENDING' ? count + 1 : count), 0);
  }, [claims]);

  const waiverSystem = settings?.waiverSettings?.system;

  const totalBudget = useMemo(() => {
    const ws = settings?.waiverSettings;
    return typeof ws?.faabBudget === 'number' ? ws.faabBudget : undefined;
  }, [settings]);

  const minimumBid = useMemo(() => {
    const ws = settings?.waiverSettings;
    return typeof ws?.minimumBid === 'number' ? ws.minimumBid : undefined;
  }, [settings]);

  const namedActivity = useMemo<ActivityFeedItem[]>(() => {
    return activityPage.items.map((it) => ({
      ...it,
      playerName: it.playerId
        ? playersIdx?.[it.playerId]?.name || `Player ${it.playerId}`
        : undefined,
      dropPlayerName: it.dropPlayerId
        ? playersIdx?.[it.dropPlayerId]?.name || `Player ${it.dropPlayerId}`
        : undefined,
      teamName: it.userId ? membersIndex?.[it.userId]?.teamName : undefined,
    }));
  }, [activityPage.items, playersIdx, membersIndex]);

  // Reports only what the server stored; the form keeps the bid on any failure.
  const handleSubmitClaim = useCallback(
    async (claim: Partial<WaiverClaim>): Promise<WaiverClaimSubmitResult> => {
      if (!effectiveUserId || !leagueId) {
        return { ok: false, error: 'Sign in to submit a waiver claim' };
      }

      if (!claim.playerId) {
        console.error('[handleSubmitClaim] Missing required playerId');
        return { ok: false, error: 'Select a player' };
      }
      if (!roster?.id) {
        console.error('[handleSubmitClaim] No roster found for user');
        return { ok: false, error: 'No roster found for your account' };
      }

      let stored: {
        id?: string;
        playerId?: string;
        dropPlayerId?: string;
        bidAmount?: number;
        settlesAt?: string;
      };
      try {
        const res = await authenticatedFetch(
          `/api/leagues/${leagueId}/waivers/submit`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: effectiveUserId,
              teamId: roster.id,
              playerId: String(claim.playerId),
              dropPlayerId: claim.dropPlayerId,
              bidAmount: claim.bidAmount,
            }),
          },
          effectiveUserId
        );

        const j = (await res.json().catch(() => ({}))) as typeof stored & { error?: string };
        if (!res.ok) {
          console.error('[handleSubmitClaim] Failed:', j);
          return { ok: false, error: j?.error || 'Failed to submit waiver claim' };
        }
        stored = j;
      } catch (err) {
        console.error('[handleSubmitClaim] Error:', err);
        return { ok: false, error: 'Failed to submit waiver claim' };
      }

      markSaved();
      if (stored.id) {
        const claimedRow = { [stored.id]: String(claim.playerId) };
        setClaimedRows((prev) => ({ ...prev, ...claimedRow }));
      }
      // The claim is stored; a failed refresh must not report it as lost.
      await loadWaiverSnapshot({ includePlayers: false }).catch((error: unknown) => {
        console.error('Waiver refresh after claim failed', error);
      });

      if (!stored.id || !stored.playerId) {
        return {
          ok: false,
          error: 'The server did not confirm the claim. Check My claims before bidding again.',
        };
      }
      return {
        ok: true,
        claim: {
          id: stored.id,
          playerName:
            playersIdx?.[stored.playerId]?.name || claim.playerName || `Player ${stored.playerId}`,
          bidAmount: stored.bidAmount,
          settlesAt: stored.settlesAt ? parseDate(stored.settlesAt) : undefined,
          dropPlayerName: stored.dropPlayerId
            ? playersIdx?.[stored.dropPlayerId]?.name ||
              claim.dropPlayerName ||
              `Player ${stored.dropPlayerId}`
            : undefined,
        },
      };
    },
    [effectiveUserId, leagueId, loadWaiverSnapshot, markSaved, playersIdx, roster?.id]
  );

  const postClaimChange = useCallback(
    async (
      action: 'cancel' | 'update',
      body: object,
      fallback: string
    ): Promise<WaiverClaimUpdateResult> => {
      if (!effectiveUserId || !leagueId) return { ok: false, error: fallback };
      try {
        const res = await authenticatedFetch(
          `/api/leagues/${leagueId}/waivers/${action}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: effectiveUserId, ...body }),
          },
          effectiveUserId
        );
        if (res.ok) return { ok: true };
        const refusal = (await res.json().catch(() => ({}))) as { error?: string };
        console.error(`Waiver claim ${action} refused`, refusal);
        return { ok: false, error: refusal.error || fallback };
      } catch (error) {
        console.error(`Waiver claim ${action} failed`, error);
        return { ok: false, error: fallback };
      }
    },
    [effectiveUserId, leagueId]
  );

  const handleCancelClaim = useCallback(
    async (id: string): Promise<WaiverClaimUpdateResult> => {
      const refused = 'The claim was not cancelled. It is still active.';
      const result = await postClaimChange('cancel', { claimId: id }, refused);
      if (!result.ok) return result;

      // The claim is cancelled; a failed refresh must not report it as still active.
      markSaved();
      setClaims((prev) =>
        prev.map((claim) => (claim.id === id ? { ...claim, status: 'CANCELLED' } : claim))
      );
      // Another team's claim or a recent drop may still hold the player, so ask the server.
      await loadWaiverSnapshot({
        includePlayers: true,
        playersQuery: wantedPlayersQuery.current,
      }).catch((error: unknown) => {
        console.error('Waiver refresh after a cancel failed', error);
        setWaiverLoadErrors((prev) => ({
          ...prev,
          list: 'The claim was cancelled, but this page did not refresh.',
        }));
      });
      return result;
    },
    [loadWaiverSnapshot, markSaved, postClaimChange]
  );

  const handleUpdateClaims = useCallback(
    async (change: WaiverClaimChange): Promise<WaiverClaimUpdateResult> => {
      const before = claims;
      // The row moves as it is pressed; a refusal puts it back.
      if ('order' in change) {
        setClaims((prev) =>
          prev.map((claim) => {
            const place = change.order.indexOf(claim.id);
            return place === -1 ? claim : { ...claim, priority: place + 1 };
          })
        );
      }
      const result = await postClaimChange(
        'update',
        change,
        'Your claims were not changed. Try again.'
      );
      if (result.ok) {
        markSaved();
        if ('claimId' in change) {
          setClaims((prev) =>
            prev.map((claim) =>
              claim.id === change.claimId
                ? { ...claim, dropPlayerId: change.dropPlayerId ?? undefined }
                : claim
            )
          );
        }
        return result;
      }
      if ('order' in change) setClaims(before);
      // The claim may have been decided or cancelled somewhere else.
      await loadWaiverSnapshot({ includePlayers: false }).catch((error: unknown) => {
        console.error('Waiver refresh after a refused change failed', error);
      });
      return result;
    },
    [claims, loadWaiverSnapshot, markSaved, postClaimChange]
  );

  // Settled claims move players on and off rosters, so the free agents are read again too.
  const refreshAfterProcessing = useCallback(async () => {
    markSaved();
    await loadWaiverSnapshot({
      includePlayers: true,
      playersQuery: wantedPlayersQuery.current,
    }).catch((error: unknown) => {
      console.error('Waiver refresh after processing failed', error);
      setWaiverLoadErrors((prev) => ({
        ...prev,
        list: 'The claims were processed, but this page did not refresh.',
      }));
    });
  }, [loadWaiverSnapshot, markSaved]);

  const handleAddFreeAgent = useCallback(
    async ({
      playerId,
      playerName,
      dropPlayerId,
      dropPlayerName,
    }: {
      playerId: string;
      playerName: string;
      dropPlayerId?: string;
      dropPlayerName?: string;
    }): Promise<WaiverClaimSubmitResult> => {
      if (!effectiveUserId) {
        return { ok: false, error: 'Sign in to add a free agent.' };
      }
      try {
        const res = await authenticatedFetch(
          `/api/leagues/${encodeURIComponent(leagueId)}/roster/add`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              playerId,
              ...(dropPlayerId ? { dropPlayerId } : {}),
            }),
          },
          effectiveUserId
        );
        if (!res.ok) {
          // This route answers { error: { message, code } }: read the text, never pass the object on.
          // The claim form shows it beside the player.
          const { message } = readRefusal(
            await res.json().catch(() => null),
            res.status,
            `Could not add ${playerName}. Try again in a moment.`
          );
          return { ok: false, error: message };
        }
        markSaved();
        // The player is added; a failed refresh must not report him as refused, but the lists on screen
        // are now behind, so the page offers its retry.
        await loadWaiverSnapshot({
          includePlayers: true,
          playersQuery: wantedPlayersQuery.current,
        }).catch((error: unknown) => {
          console.error('Waiver refresh after an add failed', error);
          setWaiverLoadErrors((prev) => ({
            ...prev,
            list: `${playerName} was added, but this page did not refresh.`,
          }));
        });
        return {
          ok: true,
          claim: {
            id: playerId,
            playerName,
            dropPlayerName,
          },
        };
      } catch {
        return { ok: false, error: `Could not add ${playerName}. Try again.` };
      }
    },
    [effectiveUserId, leagueId, loadWaiverSnapshot, markSaved]
  );

  const handleLoadMorePlayers = useCallback(async () => {
    if (!hasMorePlayers || !playersCursor || loadingMorePlayers) return;
    try {
      setLoadingMorePlayers(true);
      await loadWaiverSnapshot({
        includePlayers: true,
        appendPlayers: true,
        includeActivity: false,
        playersCursor,
        playersQuery: shownPlayersQuery.current,
      });
    } catch (err) {
      console.error('Load more players error', err);
      setWaiverLoadErrors((prev) => ({
        ...prev,
        players: 'Could not load more free agents. Try again.',
      }));
    } finally {
      setLoadingMorePlayers(false);
    }
  }, [hasMorePlayers, loadWaiverSnapshot, loadingMorePlayers, playersCursor]);

  const balanceStatus: 'loaded' | 'failed' | 'loading' = snapshotLoaded
    ? 'loaded'
    : waiverLoadErrors.snapshot
      ? 'failed'
      : 'loading';

  return {
    availablePlayers: shownPlayers,
    rosterDropOptions,
    mappedClaims,
    namedActivity,
    remainingFAAB,
    pendingBids,
    pendingClaimsCount,
    totalBudget,
    waiverSystem,
    waiverPriority,
    minimumBid,
    balanceStatus,
    userTeamName: roster?.teamName,
    selectedCategories,
    categoryDirections,
    teamCategoryProfile,
    hasMorePlayers,
    playerPool,
    loadingMorePlayers,
    hasMoreActivity: activityPage.items.length > 0 && activityPage.hasMore,
    loadingMoreActivity,
    waiverLoadError,
    retryingWaiverSnapshot,
    closedReason,
    playersSearchStatus,
    setPlayersQuery,
    retryPlayersSearch,
    handleRetryWaiverSnapshot,
    handleSubmitClaim,
    handleAddFreeAgent,
    handleCancelClaim,
    handleUpdateClaims,
    refreshAfterProcessing,
    handleLoadMorePlayers,
    handleLoadMoreActivity,
  };
}
