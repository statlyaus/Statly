'use client';

import React, {
  use,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';

import DraftQueue from '@/components/draft/DraftQueue';
import PlayerGrid from '@/components/draft/PlayerGrid';
import type { PlayerGridSortKey } from '@/components/draft/PlayerGridControls';
import { SquadBuildAnalyzerPanel } from '@/components/draft/SquadBuildAnalyzerPanel';
import { toggleComparisonPlayerId } from '@/components/draft/playerComparisonModel';
import {
  isSeasonCachedLocally,
  type OwnershipFilter,
} from '@/components/draft/playerResearchModel';
import { sortDraftPlayers, type CategoryDirections } from '@/components/draft/sortDraftPlayers';
import { filterDraftPlayers } from '@/components/draft/unifiedDraftRoomHelpers';
import { useConfirmUnwatch } from '@/components/draft/useConfirmUnwatch';
import { useQueueChanges } from '@/components/draft/useQueueChanges';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { Spinner } from '@/components/ui/Spinner';
import { alertStyles, badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import { usePageData } from '@/components/league/usePageData';
import { useIsPhone } from '@/hooks/useIsPhone';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { isAvoidWatchlistNote } from '@/lib/players/watchlistNotes';
import { cn } from '@/lib/utils';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import type { DraftPlayer } from '@/types/draft';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { League } from '@/types/leagues';

import { requestLeaguePlayers } from './leaguePlayersRequest';
import type { LeaguePlayersPreview } from './researchPreview';
import { ResearchPhoneList, type ResearchPhoneListProps } from './ResearchPhoneList';
import { shortlistNotice } from './shortlistNotice';

export interface LeaguePlayersApiPayload {
  leagueId: string;
  seasonYear: number | null;
  teamCount?: number;
  positionLimits?: DraftPositionLimits;
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: CategoryDirections;
  statSeason: number;
  statSeasons: number[];
  draft: {
    id: string;
    status: string;
    canWatchlist?: boolean;
    canQueue?: boolean;
  } | null;
  queuePlayerIds: string[];
  watchedPlayerIds: string[];
  watchlistItems?: Array<{
    playerId: string;
    priority: number;
    notes: string | null;
  }>;
  keptPlayerIds: string[];
  closedReason?: string;
  players: DraftPlayer[];
}

export interface LeaguePlayersResearchPanelProps {
  league: League;
  currentUserId?: string;
  onOpenDraft?: () => void;
  /** A phone's first screen, on its way with the page. */
  initialPreview?: Promise<LeaguePlayersPreview | null> | null;
}

const AVAILABLE_POSITIONS = ['ALL', 'DEF', 'MID', 'RUC', 'FWD', 'DPP'];

// Research has no pick to make. One function, so the list's rows see the same one on every render.
const ignorePlayerSelect = () => {};

export function LeaguePlayersResearchPanel({
  league,
  currentUserId,
  onOpenDraft,
  initialPreview,
}: LeaguePlayersResearchPanelProps): React.JSX.Element {
  const isPhone = useIsPhone();
  const previewOnItsWay = usePageData(initialPreview);
  const preview = previewOnItsWay ? use(previewOnItsWay) : null;
  const [loaded, setLoaded] = useState<LeaguePlayersApiPayload | null>(null);
  const snapshot = loaded ?? preview;
  // Only the first screen is here. A search or a tapped name takes effect when the players arrive;
  // filters wait for everyone to choose from, and the queue and watchlist wait, because that answer would put them back as they were.
  const previewing = loaded === null;
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [mutationFeedback, setMutationFeedback] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [positionFilter, setPositionFilter] = useState<string>('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('ALL');
  const [sortBy, setSortBy] = useState<PlayerGridSortKey>('statlyZ');

  const [savedQueuePlayerIds, setSavedQueuePlayerIds] = useState<string[]>(
    preview?.queuePlayerIds ?? []
  );
  const [watchedPlayerIds, setWatchedPlayerIds] = useState<string[]>(
    preview?.watchedPlayerIds ?? []
  );
  const [watchlistItems, setWatchlistItems] = useState<
    Array<{ playerId: string; priority: number; notes: string | null }>
  >(preview?.watchlistItems ?? []);
  const [pendingWatchlistIds, setPendingWatchlistIds] = useState<string[]>([]);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [comparedPlayerIds, setComparedPlayerIds] = useState<string[]>([]);
  const [puntedCategories, setPuntedCategories] = useState<FantasyCategoryKey[]>([]);

  const handleToggleComparedPlayer = useCallback((playerId: string) => {
    setComparedPlayerIds((current) => toggleComparisonPlayerId(current, playerId));
  }, []);

  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastRequestedSeasonRef = useRef<number | null | undefined>(undefined);

  const loadResearchPool = useCallback(
    async (requestedSeason?: number | null) => {
      if (!currentUserId) {
        setLoading(false);
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const requestId = ++requestIdRef.current;
      lastRequestedSeasonRef.current = requestedSeason;

      setLoading(true);
      setError(null);
      try {
        const response = await requestLeaguePlayers(league.id, currentUserId, {
          statSeason: requestedSeason,
          signal: controller.signal,
        });
        if (controller.signal.aborted || requestId !== requestIdRef.current) {
          return;
        }
        const body = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: LeaguePlayersApiPayload;
          error?: { message?: string };
        } | null;
        if (controller.signal.aborted || requestId !== requestIdRef.current) {
          return;
        }

        if (!response.ok || !body?.success || !body.data) {
          throw new Error(
            body?.error?.message ?? 'Player research data could not be loaded. Try again.'
          );
        }

        setLoaded(body.data);
        setSavedQueuePlayerIds(body.data.queuePlayerIds);
        setWatchedPlayerIds(body.data.watchedPlayerIds);
        setWatchlistItems(
          body.data.watchlistItems ??
            body.data.watchedPlayerIds.map((playerId, index) => ({
              playerId,
              priority: index + 1,
              notes: null,
            }))
        );
      } catch (err) {
        if (controller.signal.aborted || requestId !== requestIdRef.current) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Player research data could not be loaded. Try again.'
        );
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [currentUserId, league.id]
  );

  useEffect(() => {
    void loadResearchPool();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadResearchPool]);

  const draft = snapshot?.draft ?? null;
  const canManageShortlist = Boolean(
    currentUserId && draft && (draft.canWatchlist ?? draft.status.toUpperCase() !== 'COMPLETED')
  );
  const canManageQueue = Boolean(canManageShortlist && (draft?.canQueue ?? true));

  const handleStatSeasonChange = useCallback(
    (nextSeason: number) => {
      if (!snapshot) return;
      // Seasons already present in recentSeasons (along with their YoY baseline) project
      // synchronously in PlayerGrid; only fetch older seasons outside the cached window.
      if (!isSeasonCachedLocally(snapshot.players, nextSeason, snapshot.statSeasons)) {
        void loadResearchPool(nextSeason);
      }
    },
    [loadResearchPool, snapshot]
  );

  const { confirmUnwatch, confirmUnwatchDialog } = useConfirmUnwatch();
  const handleToggleWatchlist = useCallback(
    async (player: DraftPlayer) => {
      if (!draft || !currentUserId || !canManageShortlist) return;
      const isWatched = watchedPlayerIds.includes(player.id);
      const note = watchlistItems.find((item) => item.playerId === player.id)?.notes;
      if (!(await confirmUnwatch(player.name, note))) return;
      const previousItems = watchlistItems;
      const nextPriority =
        watchlistItems.reduce((max, item) => Math.max(max, item.priority), 0) + 1;
      setMutationFeedback(null);
      setPendingWatchlistIds((current) => [...current, player.id]);
      setWatchedPlayerIds((current) =>
        isWatched ? current.filter((id) => id !== player.id) : [...current, player.id]
      );
      setWatchlistItems((current) =>
        isWatched
          ? current.filter((item) => item.playerId !== player.id)
          : [...current, { playerId: player.id, priority: nextPriority, notes: null }]
      );

      try {
        const endpoint = isWatched
          ? `/api/drafts/${encodeURIComponent(draft.id)}/watchlist?playerId=${encodeURIComponent(player.id)}`
          : `/api/drafts/${encodeURIComponent(draft.id)}/watchlist`;
        const response = await authenticatedFetch(
          endpoint,
          isWatched
            ? { method: 'DELETE' }
            : {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ playerId: player.id, priority: nextPriority }),
              },
          currentUserId
        );
        if (!response.ok) {
          throw new Error('Watchlist update could not be saved.');
        }
      } catch {
        setWatchedPlayerIds((current) =>
          isWatched ? [...current, player.id] : current.filter((id) => id !== player.id)
        );
        setWatchlistItems(previousItems);
        setMutationFeedback('Watchlist not updated. Check your connection and try again.');
      } finally {
        setPendingWatchlistIds((current) => current.filter((id) => id !== player.id));
      }
    },
    [canManageShortlist, confirmUnwatch, currentUserId, draft, watchedPlayerIds, watchlistItems]
  );

  const handleSaveWatchlistNote = useCallback(
    async (playerId: string, notes: string | null) => {
      if (!draft || !currentUserId || !canManageShortlist) return;
      const normalized = notes?.trim() ? notes.trim() : null;
      const previousWatched = watchedPlayerIds;
      const previousItems = watchlistItems;
      const existsInWatchlist = watchlistItems.some((item) => item.playerId === playerId);
      const nextPriority =
        watchlistItems.reduce((max, item) => Math.max(max, item.priority), 0) + 1;
      setMutationFeedback(null);
      setPendingWatchlistIds((current) => [...current, playerId]);
      if (!watchedPlayerIds.includes(playerId)) {
        setWatchedPlayerIds((current) => [...current, playerId]);
      }
      setWatchlistItems((current) => {
        if (current.some((item) => item.playerId === playerId)) {
          return current.map((item) =>
            item.playerId === playerId ? { ...item, notes: normalized } : item
          );
        }
        return [...current, { playerId, priority: nextPriority, notes: normalized }];
      });

      try {
        const response = await authenticatedFetch(
          `/api/drafts/${encodeURIComponent(draft.id)}/watchlist`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              playerId,
              ...(existsInWatchlist ? {} : { priority: nextPriority }),
              notes: normalized ?? '',
            }),
          },
          currentUserId
        );
        if (!response.ok) {
          throw new Error('Player note could not be saved.');
        }
      } catch (err) {
        setWatchedPlayerIds(previousWatched);
        setWatchlistItems(previousItems);
        setMutationFeedback('Player note not saved. Check your connection and try again.');
        throw err instanceof Error ? err : new Error('Player note could not be saved.');
      } finally {
        setPendingWatchlistIds((current) => current.filter((id) => id !== playerId));
      }
    },
    [canManageShortlist, currentUserId, draft, watchedPlayerIds, watchlistItems]
  );

  const saveQueue = useCallback(
    async (nextQueueIds: string[], basePlayerIds: string[]): Promise<string[]> => {
      if (!draft || !currentUserId) throw new Error('The queue is not open yet.');
      const response = await authenticatedFetch(
        `/api/drafts/${encodeURIComponent(draft.id)}/pre-queue`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            queue: nextQueueIds.map((playerId, index) => ({
              playerId,
              rank: index + 1,
            })),
            // Lets the server keep players queued on another device since this list loaded.
            basePlayerIds,
          }),
        },
        currentUserId
      );
      if (!response.ok) {
        throw new Error('Pre-draft queue could not be saved.');
      }
      const body = (await response.json().catch(() => null)) as {
        data?: { queue?: { playerId: string }[] };
      } | null;
      const savedQueueIds = body?.data?.queue?.map((item) => item.playerId) ?? nextQueueIds;
      setSavedQueuePlayerIds(savedQueueIds);
      return savedQueueIds;
    },
    [currentUserId, draft]
  );
  const {
    queue: queuePlayerIds,
    isSaving: isQueuePending,
    changeQueue,
    togglePlayer,
  } = useQueueChanges(savedQueuePlayerIds, saveQueue);

  const reportQueueSave = useCallback(async (saving: Promise<boolean>): Promise<boolean> => {
    setMutationFeedback(null);
    const saved = await saving;
    if (!saved) {
      setMutationFeedback('Pre-draft queue not saved. Check your connection and try again.');
    }
    return saved;
  }, []);

  const handleQueueUpdate = useCallback(
    (nextQueueIds: string[]) => reportQueueSave(changeQueue(() => nextQueueIds)),
    [changeQueue, reportQueueSave]
  );

  const handleToggleQueue = useCallback(
    (player: DraftPlayer) => void reportQueueSave(togglePlayer(player.id)),
    [reportQueueSave, togglePlayer]
  );

  const allPlayers = useMemo(() => snapshot?.players ?? [], [snapshot?.players]);

  useEffect(() => {
    if (allPlayers.length === 0) return;
    const availableIdSet = new Set(allPlayers.map((player) => player.id));
    setComparedPlayerIds((current) => {
      const next = current.filter((id) => availableIdSet.has(id));
      return next.length === current.length ? current : next;
    });
  }, [allPlayers]);
  const selectedCategories = useMemo(
    () => snapshot?.selectedCategories ?? league.categories,
    [league.categories, snapshot?.selectedCategories]
  );
  const categoryDirections = useMemo(
    () => snapshot?.categoryDirections ?? {},
    [snapshot?.categoryDirections]
  );
  const snapshotTeamCount = snapshot?.teamCount;
  const snapshotPositionLimits = snapshot?.positionLimits;
  const vorpConfig = useMemo(
    () => ({
      teamCount: snapshotTeamCount ?? league.maxTeams,
      positionLimits: snapshotPositionLimits,
    }),
    [league.maxTeams, snapshotPositionLimits, snapshotTeamCount]
  );

  const notesByPlayerId = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of watchlistItems) {
      if (item.notes) map.set(item.playerId, item.notes);
    }
    return map;
  }, [watchlistItems]);

  const playersById = useMemo(
    () => new Map(allPlayers.map((player) => [player.id, player])),
    [allPlayers]
  );

  const queuedPlayers = useMemo(
    () =>
      queuePlayerIds
        .map((id) => playersById.get(id))
        .filter((player): player is DraftPlayer => Boolean(player)),
    [playersById, queuePlayerIds]
  );

  const watchedTargetPlayers = useMemo(
    () =>
      watchlistItems
        .filter((item) => !isAvoidWatchlistNote(item.notes))
        .map((item) => playersById.get(item.playerId))
        .filter((player): player is DraftPlayer => Boolean(player)),
    [playersById, watchlistItems]
  );

  // Only the list leaves them out: a coach who queued one still sees him in the queue.
  const listedPlayers = useMemo(() => {
    const kept = new Set(snapshot?.keptPlayerIds);
    return allPlayers.filter((player) => !kept.has(player.id));
  }, [allPlayers, snapshot?.keptPlayerIds]);
  const keptCount =
    loaded || !preview ? allPlayers.length - listedPlayers.length : preview.preview.keptCount;

  const filteredAndSortedPlayers = useMemo(
    () =>
      sortDraftPlayers(
        filterDraftPlayers(listedPlayers, deferredQuery, positionFilter).filter(
          (player) => ownershipFilter === 'ALL' || player.leagueStatus?.kind === ownershipFilter
        ),
        sortBy,
        categoryDirections
      ),
    [categoryDirections, deferredQuery, listedPlayers, ownershipFilter, positionFilter, sortBy]
  );

  if (!currentUserId) {
    return (
      <div className="border border-border bg-card p-6 text-sm text-muted-foreground" role="status">
        Sign in to research players for this league.
      </div>
    );
  }

  if (loading && !snapshot) {
    return (
      <div className="flex min-h-48 items-center justify-center border border-border bg-card p-8">
        <Spinner label="Loading player research" />
      </div>
    );
  }

  if (error && !loaded) {
    return (
      <div role="alert" className={cn(alertStyles({ tone: 'error' }), 'p-5 text-sm')}>
        <p className="font-semibold">Player research did not load.</p>
        <p className="mt-1 text-muted-foreground">{error}</p>
        <button
          type="button"
          onClick={() => void loadResearchPool()}
          className={buttonStyles({
            variant: 'primary',
            size: 'sm',
            className: 'mt-4 max-md:min-h-11',
          })}
        >
          Try again
        </button>
      </div>
    );
  }

  const draftOver = draft?.status.toUpperCase() === 'COMPLETED';
  const draftRoomHref = draft && !draftOver ? `/drafts/${encodeURIComponent(draft.id)}` : null;

  const gridProps: ResearchPhoneListProps = {
    mode: 'research' as const,
    canManageShortlist: canManageShortlist,
    canManageQueue: canManageQueue,
    referenceYear: snapshot?.seasonYear ?? snapshot?.statSeasons[0] ?? null,
    players: filteredAndSortedPlayers,
    allPlayers: allPlayers,
    totalPlayers: listedPlayers.length,
    selectedCategories: selectedCategories,
    categoryDirections: categoryDirections,
    vorpConfig,
    selection: {
      canMakePick: false,
      queuedPlayerIds: queuePlayerIds,
      watchedPlayerIds,
      pendingWatchlistPlayerIds: pendingWatchlistIds,
      notesByPlayerId,
      isLoading: loading,
    },
    filters: {
      searchQuery,
      onSearchChange: setSearchQuery,
      positionFilter,
      onPositionFilterChange: setPositionFilter,
      availablePositions: AVAILABLE_POSITIONS,
      sortBy,
      onSortChange: setSortBy,
      statSeason: snapshot?.statSeason ?? null,
      statSeasons: snapshot?.statSeasons ?? [],
      onStatSeasonChange: handleStatSeasonChange,
      ...(draftOver ? { ownershipFilter, onOwnershipFilterChange: setOwnershipFilter } : {}),
    },
    actions: {
      onPlayerSelect: ignorePlayerSelect,
      onToggleQueue: handleToggleQueue,
      onToggleWatchlist: handleToggleWatchlist,
      onSaveWatchlistNote: canManageShortlist
        ? (playerId, notes) => handleSaveWatchlistNote(playerId, notes)
        : undefined,
    },
    onPuntedCategoriesChange: setPuntedCategories,
    inspectedPlayerId: inspectedPlayerId,
    onInspectedPlayerIdChange: setInspectedPlayerId,
    comparedPlayerIds: comparedPlayerIds,
    onComparedPlayerIdsChange: setComparedPlayerIds,
  };

  return (
    <div className="space-y-4 max-md:space-y-3">
      {confirmUnwatchDialog}
      <section className="border border-border bg-card px-4 py-4 max-md:p-3 md:px-6">
        <div className="flex flex-col gap-3 max-md:flex-row max-md:flex-wrap max-md:items-center max-md:justify-between lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="heading-section text-foreground">Player research</h2>
            <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
              Every AFL player scored against {league.name}&apos;s categories across this year, last
              year, and 2 years ago, including position and club changes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManageShortlist ? (
              <span className={badgeStyles({ tone: 'neutral', caps: false })}>
                {watchedPlayerIds.length} watched
              </span>
            ) : null}
            {canManageQueue ? (
              <span className={badgeStyles({ tone: 'brand', caps: false })}>
                {queuePlayerIds.length} queued
              </span>
            ) : null}
            <Link
              href={`/drafts/practice?leagueId=${encodeURIComponent(league.id)}`}
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
            >
              Practice mock draft
            </Link>
            {draftRoomHref ? (
              <Link
                href={draftRoomHref}
                className={buttonStyles({
                  variant: 'primary',
                  size: 'sm',
                  className: 'max-md:min-h-11',
                })}
              >
                Open draft lobby
              </Link>
            ) : draft && draftOver ? (
              <Link
                href={`/drafts/history/${encodeURIComponent(draft.id)}`}
                className={buttonStyles({ size: 'sm', className: 'max-md:min-h-11' })}
              >
                Draft results
              </Link>
            ) : onOpenDraft ? (
              <button
                type="button"
                onClick={onOpenDraft}
                className={buttonStyles({ size: 'sm', className: 'max-md:min-h-11' })}
              >
                Draft setup
              </button>
            ) : null}
          </div>
        </div>

        {!draft ? (
          <p
            // The server and the browser can space a time differently.
            suppressHydrationWarning
            className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground"
          >
            {shortlistNotice(league)} You can select a player&apos;s name or Compare to see their
            stats now.
          </p>
        ) : null}

        {canManageQueue ? (
          <details className="mt-3 border-t border-border pt-2">
            <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
              Manage pre-draft queue ({queuePlayerIds.length})
            </summary>
            <div className="mt-2 border border-border bg-background" inert={previewing}>
              <DraftQueue
                queue={queuePlayerIds}
                availablePlayers={allPlayers}
                onQueueUpdate={handleQueueUpdate}
                isLoading={isQueuePending}
                showAvailableList={false}
                onInspectPlayer={setInspectedPlayerId}
                comparedPlayerIds={comparedPlayerIds}
                onToggleCompare={handleToggleComparedPlayer}
              />
            </div>
          </details>
        ) : null}
      </section>

      {error && snapshot ? (
        <div
          role="alert"
          className={cn(
            alertStyles({ tone: 'error' }),
            'flex flex-wrap items-center justify-between gap-3 p-3 text-sm'
          )}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadResearchPool(lastRequestedSeasonRef.current)}
            className={buttonStyles({
              variant: 'outline',
              size: 'sm',
              className: 'max-md:min-h-11',
            })}
          >
            Try again
          </button>
        </div>
      ) : null}

      {mutationFeedback ? (
        <div role="alert" className={cn(alertStyles({ tone: 'error' }), 'p-3 text-sm')}>
          {mutationFeedback}
        </div>
      ) : null}

      <SquadBuildAnalyzerPanel
        queuedPlayers={queuedPlayers}
        watchlistPlayers={watchedTargetPlayers}
        categories={selectedCategories}
        puntedCategories={puntedCategories}
        positionLimits={snapshotPositionLimits}
      />

      {keptCount > 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          {keptCount === 1
            ? '1 player is being kept by a team, so they are not listed. '
            : `${keptCount} players are being kept by teams, so they are not listed. `}
          <Link
            href={`/leagues/${encodeURIComponent(league.id)}?tab=draft`}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            View keepers
          </Link>
        </p>
      ) : null}

      {snapshot?.closedReason ? (
        <p className="text-sm text-muted-foreground">{snapshot.closedReason}</p>
      ) : null}

      {/* The server cannot tell a phone, so until the players arrive the styles choose. */}
      {isPhone || previewing ? (
        <div className={previewing ? 'md:hidden' : undefined}>
          <ResearchPhoneList {...gridProps} preview={loaded ? null : preview?.preview} />
        </div>
      ) : null}
      {isPhone ? null : (
        <div className={cn('min-h-[38rem]', previewing && 'max-md:hidden')}>
          {previewing ? (
            <div className="flex min-h-48 items-center justify-center border border-border bg-card p-8">
              <Spinner label="Loading player research" />
            </div>
          ) : (
            <PlayerGrid
              {...gridProps}
              className="ground-white h-auto border-border bg-card text-foreground"
            />
          )}
        </div>
      )}
    </div>
  );
}

export default LeaguePlayersResearchPanel;
