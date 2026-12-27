'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readRefusal } from '@/components/league/bloodsucker/bloodsuckerDisplay';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { FreeAgentCategoryDirection } from '@/lib/waivers/freeAgentOrder';
import type { WaiverClaimSubmitResult } from '@/components/waivers/WaiverFAABSystem';
import type { PlayerOption, WaiverTeamCategoryProfile } from '@/components/waivers/waiverHelpers';
import type { LeagueWaiverClaim, LeagueRoster, LeagueActivityItem } from '@/types/waivers';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export interface LeagueWaiversProps {
  leagueId: string;
  currentUserId?: string | null;
  initialClaims?: Array<{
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
  }>;
  initialSettings?: {
    waiverSettings?: { faabBudget?: number; minimumBid?: number; system?: string };
  };
  availablePlayers?: PlayerOption[];
  playersIndex?: Record<string, PlayerOption>;
  membersIndex?: Record<string, { userId: string; teamId?: string; teamName?: string }>;
  selectedCategories?: FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>;
  teamCategoryProfile?: WaiverTeamCategoryProfile | null;
  initialPlayersCursor?: string | null;
  initialPlayerId?: string | null;
  timeZone?: string;
}

// Minimal shape matching WaiverFAABSystem's expected userClaims prop
export interface UIWaiverClaim {
  id: string;
  playerId: string;
  playerName: string;
  playerPosition: string;
  playerTeam: string;
  action: 'add' | 'drop' | 'trade';
  dropPlayerId?: string;
  dropPlayerName?: string;
  bidAmount?: number;
  priority: number;
  status: 'pending' | 'successful' | 'failed' | 'outbid' | 'cancelled';
  submittedAt: Date;
  processedAt?: Date;
  settlesAt?: Date;
  userId: string;
  userName: string;
}

export type ActivityFeedItem = LeagueActivityItem & {
  playerName?: string;
  dropPlayerName?: string;
  teamName?: string;
};

type WaiverLoadSource = 'snapshot' | 'players';

type SerializedLeagueRoster = Omit<LeagueRoster, 'createdAt' | 'updatedAt'> & {
  createdAt?: string;
  updatedAt?: string;
};

type SerializedLeagueActivityItem = Omit<LeagueActivityItem, 'timestamp'> & {
  timestamp?: string;
};

type SerializedWaiverClaim = NonNullable<LeagueWaiversProps['initialClaims']>[number];

interface WaiverBootstrapResponse {
  claims?: SerializedWaiverClaim[];
  roster?: SerializedLeagueRoster | null;
  activity?: SerializedLeagueActivityItem[];
  remainingFAAB?: number;
  waiverPriority?: number;
  initialSettings?: LeagueWaiversProps['initialSettings'];
  availablePlayers?: NonNullable<LeagueWaiversProps['availablePlayers']>;
  playersIndex?: NonNullable<LeagueWaiversProps['playersIndex']>;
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

const ACTIVITY_PAGE_SIZE = 50;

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
  const {
    leagueId,
    initialClaims,
    initialSettings: _initialSettings,
    availablePlayers: _availablePlayers,
    playersIndex,
    membersIndex,
    selectedCategories: _selectedCategories,
    categoryDirections: _categoryDirections,
    teamCategoryProfile: _teamCategoryProfile,
    initialPlayersCursor,
    initialPlayerId,
  } = props;

  const hasInitialPlayerBootstrap =
    _availablePlayers !== undefined ||
    playersIndex !== undefined ||
    initialPlayersCursor !== undefined;
  const shouldRequestInitialPlayers = !hasInitialPlayerBootstrap;

  // Player paging state
  const [availablePlayers, setAvailablePlayers] = useState(_availablePlayers || []);
  const [playersIdx, setPlayersIdx] = useState(playersIndex || {});
  const [playersCursor, setPlayersCursor] = useState<string | null | undefined>(
    initialPlayersCursor
  );
  const [hasMorePlayers, setHasMorePlayers] = useState<boolean>(!!initialPlayersCursor);
  const [playerPool, setPlayerPool] = useState<WaiverBootstrapResponse['playerPool']>();
  const [loadingMorePlayers, setLoadingMorePlayers] = useState<boolean>(false);

  // League waiver state
  const [claims, setClaims] = useState<LeagueWaiverClaim[]>(() => {
    if (!initialClaims) return [] as LeagueWaiverClaim[];
    return initialClaims.map((claim) => mapClaim(leagueId, claim));
  });
  const [selectedCategories, setSelectedCategories] = useState<FantasyCategoryKey[]>(
    _selectedCategories || []
  );
  const [categoryDirections, setCategoryDirections] = useState<
    Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>> | undefined
  >(_categoryDirections);
  const [teamCategoryProfile, setTeamCategoryProfile] = useState<
    WaiverTeamCategoryProfile | null | undefined
  >(_teamCategoryProfile);
  const [roster, setRoster] = useState<LeagueRoster | null>(null);
  const [activity, setActivity] = useState<LeagueActivityItem[]>([]);
  const [settings, setSettings] = useState(_initialSettings);
  const [remainingFAAB, setRemainingFAAB] = useState<number | undefined>(undefined);
  const [waiverPriority, setWaiverPriority] = useState<number | undefined>(undefined);
  const [waiverLoadErrors, setWaiverLoadErrors] = useState<
    Partial<Record<WaiverLoadSource, string>>
  >({});
  const waiverLoadError = useMemo(
    () => Object.values(waiverLoadErrors)[0] ?? null,
    [waiverLoadErrors]
  );
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);
  const [retryingWaiverSnapshot, setRetryingWaiverSnapshot] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);

  // Activity paging state
  const [activityNextCursor, setActivityNextCursor] = useState<string | null>(null);
  const [activityHasMore, setActivityHasMore] = useState<boolean>(false);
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
  const lastPlayerRequest = useRef(0);
  const shownPlayerRequest = useRef(0);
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
      appendActivity = false,
      cursor,
      playersCursor: nextPlayersCursorParam,
      playersQuery,
    }: {
      signal?: AbortSignal;
      includePlayers?: boolean;
      appendPlayers?: boolean;
      /** Applied to every available player, not only the loaded pages. */
      playersQuery?: string;
      appendActivity?: boolean;
      cursor?: string | null;
      playersCursor?: string | null;
    } = {}) => {
      const replacesPlayers = includePlayers && !appendPlayers;
      const playerRequest = replacesPlayers ? ++lastPlayerRequest.current : 0;
      const pagedList = shownPlayerRequest.current;

      const url = waiverSnapshotUrl(leagueId, {
        playersLimit: includePlayers ? 100 : 0,
        activityLimit: ACTIVITY_PAGE_SIZE,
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

      if (Array.isArray(data.claims)) {
        setClaims(data.claims.map((claim) => mapClaim(leagueId, claim)));
      }
      setClosedReason(data.closedReason ?? null);
      setRoster(mapRoster(data.roster));
      setActivity((prev) => {
        const incoming = Array.isArray(data.activity) ? data.activity.map(mapActivity) : [];
        if (!appendActivity) return incoming;

        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...incoming.filter((item) => !seen.has(item.id))];
      });
      setActivityNextCursor(data.activityNextCursor ?? null);
      setActivityHasMore(Boolean(data.activityHasMore));
      setRemainingFAAB(typeof data.remainingFAAB === 'number' ? data.remainingFAAB : undefined);
      setWaiverPriority(typeof data.waiverPriority === 'number' ? data.waiverPriority : undefined);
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
        setPlayersIdx((prev) => ({ ...prev, ...data.playersIndex }));
      }
      setSnapshotLoaded(true);
      setWaiverLoadErrors((prev) => {
        if (!prev.snapshot && !(includePlayers && prev.players)) return prev;
        const next = { ...prev };
        delete next.snapshot;
        if (includePlayers) delete next.players;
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

  useEffect(() => {
    if (!effectiveUserId) return;

    const controller = new AbortController();

    const bootstrapWaivers = async () => {
      try {
        await loadWaiverSnapshot({
          signal: controller.signal,
          includePlayers: shouldRequestInitialPlayers,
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
  }, [effectiveUserId, loadWaiverSnapshot, shouldRequestInitialPlayers]);

  const handleLoadMoreActivity = useCallback(async () => {
    if (!activityNextCursor || loadingMoreActivity) return;
    try {
      setLoadingMoreActivity(true);
      await loadWaiverSnapshot({
        includePlayers: false,
        appendActivity: true,
        cursor: activityNextCursor,
      });
    } catch (err) {
      console.error('Load more activity error', err);
    } finally {
      setLoadingMoreActivity(false);
    }
  }, [activityNextCursor, loadWaiverSnapshot, loadingMoreActivity]);

  const handleRetryWaiverSnapshot = useCallback(async () => {
    if (retryingWaiverSnapshot) return;

    try {
      setRetryingWaiverSnapshot(true);
      await loadWaiverSnapshot({
        includePlayers: shouldRequestInitialPlayers && availablePlayers.length === 0,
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
    shouldRequestInitialPlayers,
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

  const mappedClaims: UIWaiverClaim[] = useMemo(() => {
    return claims.map((c) => ({
      id: c.id,
      playerId: c.playerId,
      playerName: playersIdx?.[c.playerId]?.name || `Player ${c.playerId}`,
      playerPosition: playersIdx?.[c.playerId]?.position || '',
      playerTeam: playersIdx?.[c.playerId]?.team || '',
      action: 'add',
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
    return activity.map((it) => ({
      ...it,
      playerName: it.playerId
        ? playersIdx?.[it.playerId]?.name || `Player ${it.playerId}`
        : undefined,
      dropPlayerName: it.dropPlayerId
        ? playersIdx?.[it.dropPlayerId]?.name || `Player ${it.dropPlayerId}`
        : undefined,
      teamName: it.userId ? membersIndex?.[it.userId]?.teamName : undefined,
    }));
  }, [activity, playersIdx, membersIndex]);

  // Reports only what the server stored; the form keeps the bid on any failure.
  const handleSubmitClaim = useCallback(
    async (claim: Partial<UIWaiverClaim>): Promise<WaiverClaimSubmitResult> => {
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
              priority: claim.priority ?? 1,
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
    [effectiveUserId, leagueId, loadWaiverSnapshot, playersIdx, roster?.id]
  );

  const handleCancelClaim = useCallback(
    async (id: string) => {
      if (!effectiveUserId || !leagueId) return;
      try {
        const res = await authenticatedFetch(
          `/api/leagues/${leagueId}/waivers/cancel`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: effectiveUserId, claimId: id }),
          },
          effectiveUserId
        );
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          console.error('Cancel claim failed', j);
          setSubmitError(j.error || 'The claim was not cancelled. It is still active.');
          return;
        }
        setSubmitError(null);
        await loadWaiverSnapshot({ includePlayers: false });
      } catch (err) {
        console.error('Failed to cancel waiver claim', err);
        setSubmitError('The claim was not cancelled. It is still active.');
      }
    },
    [effectiveUserId, leagueId, loadWaiverSnapshot]
  );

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
        setSubmitError(null);
        // The player is added; a failed refresh must not report him as refused, but the lists on screen
        // are now behind, so the page offers its retry.
        await loadWaiverSnapshot({
          includePlayers: true,
          playersQuery: wantedPlayersQuery.current,
        }).catch((error: unknown) => {
          console.error('Waiver refresh after an add failed', error);
          setWaiverLoadErrors((prev) => ({
            ...prev,
            snapshot: `${playerName} was added, but this page did not refresh.`,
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
    [effectiveUserId, leagueId, loadWaiverSnapshot]
  );

  const handleLoadMorePlayers = useCallback(async () => {
    if (!hasMorePlayers || !playersCursor || loadingMorePlayers) return;
    try {
      setLoadingMorePlayers(true);
      await loadWaiverSnapshot({
        includePlayers: true,
        appendPlayers: true,
        appendActivity: false,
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
    availablePlayers,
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
    hasMoreActivity: activity.length > 0 && activityHasMore,
    loadingMoreActivity,
    waiverLoadError,
    retryingWaiverSnapshot,
    submitError,
    closedReason,
    playersSearchStatus,
    setPlayersQuery,
    retryPlayersSearch,
    handleRetryWaiverSnapshot,
    handleSubmitClaim,
    handleAddFreeAgent,
    handleCancelClaim,
    handleLoadMorePlayers,
    handleLoadMoreActivity,
  };
}
