'use client';

import { useMemo, useCallback, useState, useDeferredValue, useEffect, useRef } from 'react';

import Link from 'next/link';
import { LayoutGrid, MessagesSquare } from 'lucide-react';

import DraftWatchlist from '@/components/draft/DraftWatchlist';
import LivePickHeader from '@/components/draft/LivePickHeader';
import PickFeed from '@/components/draft/PickFeed';
import { PickAnnouncer } from '@/components/draft/PickAnnouncer';
import { ResearchPhoneList } from '@/components/league/players/ResearchPhoneList';
import { useLeagueSocialWidget } from '@/components/league/social/LeagueSocialWidgetProvider';
import { buttonStyles, focusOutline, textLinkStyles } from '@/components/ui/controlStyles';
import DraftErrorBoundary from '@/components/ui/ErrorBoundary';
import { useDraft } from '@/contexts/DraftContext';
import { useFocusTrap } from '@/hooks/useAccessibility';
import { useIsPhone } from '@/hooks/useIsPhone';
import { isDraftBeforeStart } from '@/lib/draftRoomSequencing';
import { countDraftedByLine } from '@/lib/players/positionalVorp';
import { isAvoidWatchlistNote } from '@/lib/players/watchlistNotes';
import { cn } from '@/lib/utils';
import {
  toDraftPickTrainStateFromHeaderData,
  toLivePickHeaderData,
  toFeedPicks,
  toFeedParticipants,
} from '@/lib/mappers/draftUiMappers';
import { createAutoPickRosterFit } from '@/lib/draft/autoPickRosterFit';
import type { DraftPlayer, DraftParticipant, DraftPick } from '@/types/draft';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import { BloodsuckerDrawPanel } from '@/components/league/bloodsucker/BloodsuckerDrawPanel';

import { ClockSoundButton } from './ClockSoundButton';
import ConnectionStatus from './ConnectionStatus';
import { DraftComingUp } from './DraftComingUp';
import DraftControls from './DraftControls';
import DraftLeftRail, { RosterPanel } from './DraftLeftRail';
import { DraftPhoneHeader, type DraftPhoneView } from './DraftPhoneHeader';
import DraftQueue from './DraftQueue';
import DraftStatusBanner from './DraftStatusBanner';
import LiveDraftBoardModal from './LiveDraftBoardModal';
import PlayerGrid, { type PlayerGridProps } from './PlayerGrid';
import { SquadBuildAnalyzerPanel } from './SquadBuildAnalyzerPanel';
import { toggleComparisonPlayerId } from './playerComparisonModel';
import { isSeasonCachedLocally } from './playerResearchModel';
import { sortDraftPlayers, type PlayerSortKey } from './sortDraftPlayers';
import {
  DraftQueueFeedbackBanner,
  DraftRoomErrorScreen,
  DraftRoomLoadingScreen,
  DraftRoomNotFoundScreen,
  DraftStartFeedbackBanner,
  WatchlistFeedbackBanner,
} from './DraftRoomBanners';

import { PickStatusBanner } from './PickStatusBanner';
import { useConfirmUnwatch } from './useConfirmUnwatch';
import { useDraftBoardStaleness } from './useDraftBoardStaleness';
import { useDraftQueueActions } from './useDraftQueueActions';
import { useTurnAlerts } from './useTurnAlerts';
import {
  buildRosterSlots,
  filterDraftPlayers,
  type UnifiedDraftRoomProps,
} from './unifiedDraftRoomHelpers';

// One shared empty list each, so an empty queue or watchlist does not look changed on every render.
const NO_PLAYER_IDS: string[] = [];
const NO_WATCHLIST_ITEMS: ReturnType<typeof useDraft>['watchlistItems'] = [];
const NO_CATEGORIES: FantasyCategoryKey[] = [];

export default function UnifiedDraftRoom({ draftId, userId }: UnifiedDraftRoomProps) {
  const draft = useDraft();
  const { open: openLeagueSocial, setLeagueContext } = useLeagueSocialWidget();
  // The draft value changes on every room update; these do not, so the player rows can sit it out.
  const { forceRefresh, makePick, toggleWatchlist, updateQueue } = draft;
  // A finished Bloodsucker draw clears the "Choose a Bloodsucker" readiness blocker.
  const refreshAfterDraw = useCallback(() => void forceRefresh(), [forceRefresh]);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [positionFilter, setPositionFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<PlayerSortKey>('statlyZ');
  const [isPickFeedOpen, setIsPickFeedOpen] = useState(false);
  const [isDraftBoardOpen, setIsDraftBoardOpen] = useState(false);
  const [isMobileRailOpen, setIsMobileRailOpen] = useState(false);
  const isPhone = useIsPhone();
  const [pickedPhoneView, setPickedPhoneView] = useState<DraftPhoneView | null>(null);
  const phonePanelRef = useRef<HTMLDivElement>(null);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [comparedPlayerIds, setComparedPlayerIds] = useState<string[]>([]);
  const [puntedCategories, setPuntedCategories] = useState<FantasyCategoryKey[]>([]);

  const handleToggleComparedPlayer = useCallback((playerId: string) => {
    setComparedPlayerIds((current) => toggleComparisonPlayerId(current, playerId));
  }, []);

  // A list picked from the middle of another one opens at its top, just under the strip. So does one
  // that is off the foot of the screen, as it is below a finished draft's next steps.
  const showPhoneView = (view: DraftPhoneView) => {
    setPickedPhoneView(view);
    const panel = phonePanelRef.current;
    const strip = panel?.closest('[data-draft-room]')?.querySelector('[data-draft-phone-strip]');
    if (!panel || !strip) return;
    const { top } = panel.getBoundingClientRect();
    const { bottom } = strip.getBoundingClientRect();
    if (top < bottom || top > window.innerHeight * 0.75) {
      window.scrollBy({ top: top - bottom, behavior: 'instant' });
    }
  };

  // The trap moves focus into the mobile pick feed and returns it to the trigger on close.
  const pickFeedDialogRef = useFocusTrap<HTMLDivElement>(isPickFeedOpen && !isPhone);

  useEffect(() => {
    if (!isPickFeedOpen || isPhone) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isPhone, isPickFeedOpen]);

  // Participants/picks/players are guaranteed arrays by DraftContext
  const participants = draft.participants as DraftParticipant[];
  const picks = draft.picks as DraftPick[];
  const playersList = draft.availablePlayers as DraftPlayer[];

  useEffect(() => {
    if (playersList.length === 0) return;
    const availableIdSet = new Set(playersList.map((player) => player.id));
    setComparedPlayerIds((current) => {
      const next = current.filter((id) => availableIdSet.has(id));
      return next.length === current.length ? current : next;
    });
  }, [playersList]);
  const watchlistItems = draft.watchlistItems || NO_WATCHLIST_ITEMS;
  const watchedPlayerIds = useMemo(
    () => watchlistItems.map((item) => item.playerId),
    [watchlistItems]
  );
  const draftedPlayerIds = useMemo(
    () => picks.map((p) => p.player?.id).filter(Boolean) as string[],
    [picks]
  );
  const selectedCategories = draft.selectedCategories || NO_CATEGORIES;
  const categoryDirections = draft.categoryDirections;
  const emptyPlayerMessage =
    draft.draftReadiness?.blockers.find((blocker) => blocker.code === 'player_pool_empty')
      ?.message ?? undefined;

  // Derive "me", manager rights, and your slot once. Rights come from the league, not the order: a
  // commissioner who never picks (the Bloodsucker) still starts, pauses and resumes.
  const me = useMemo(() => participants.find((p) => p.userId === userId), [participants, userId]);
  const yourSlot = me?.draftOrder;
  const isOwner = draft.draft?.managerUserIds?.includes(userId) === true;

  // While the room may be showing an out-of-date board, the server may already have moved on: picks
  // pause and the clock shows as syncing.
  const isBoardStale = useDraftBoardStaleness(draft.connection);
  const canMakePick = draft.canMakePick && !isBoardStale;

  // Filter + sort available players (efficient & stable)
  const filteredPlayers = useMemo(() => {
    return sortDraftPlayers(
      filterDraftPlayers(playersList, deferredQuery, positionFilter),
      sortBy,
      categoryDirections
    );
  }, [playersList, deferredQuery, positionFilter, sortBy, categoryDirections]);

  // Standard AFL lineup lines + dual-position (DPP) eligibility filter
  const availablePositions = useMemo(() => ['ALL', 'DEF', 'MID', 'RUC', 'FWD', 'DPP'], []);

  // Handle player selection. makePick reports failures through draft.pickFeedback, not by throwing.
  const handlePlayerSelect = useCallback(
    async (player: DraftPlayer) => {
      if (!canMakePick) return;
      await makePick(player.id);
    },
    [canMakePick, makePick]
  );

  const handlePlayerSelectById = useCallback(
    async (playerId: string) => {
      if (!canMakePick) return;
      await makePick(playerId);
    },
    [canMakePick, makePick]
  );

  const {
    queuePlayerIds,
    isQueueMutationPending,
    queueMutationFeedback,
    queueAnnouncement,
    handleToggleQueue,
    handleQueueUpdate,
    handleRetryQueueUpdate,
    dismissQueueFeedback,
  } = useDraftQueueActions({ updateQueue, queue: me?.queue ?? NO_PLAYER_IDS });

  const { soundEnabled, toggleSound, playPickAlert } = useTurnAlerts(
    draft.isYourTurn && draft.draft?.status === 'LIVE'
  );

  // The watchlist change that did not save, kept for Try again. A failed one is undone, so making it
  // again is the same change.
  const [failedWatchlistChange, setFailedWatchlistChange] = useState<(() => Promise<void>) | null>(
    null
  );
  const changeWatchlist = useCallback(async (change: () => Promise<void>) => {
    setFailedWatchlistChange(null);
    try {
      await change();
    } catch {
      setFailedWatchlistChange(() => change);
    }
  }, []);

  const { confirmUnwatch, confirmUnwatchDialog } = useConfirmUnwatch();
  // Read when a button is pressed, so a watch or a note does not redraw every player row.
  const watchlistItemsRef = useRef(watchlistItems);
  watchlistItemsRef.current = watchlistItems;
  const toggleWatched = useCallback(
    async (playerId: string, playerName: string | undefined) => {
      const note = watchlistItemsRef.current.find((item) => item.playerId === playerId)?.notes;
      if (await confirmUnwatch(playerName ?? 'this player', note)) {
        await changeWatchlist(() => toggleWatchlist(playerId));
      }
    },
    [changeWatchlist, confirmUnwatch, toggleWatchlist]
  );
  const handleToggleWatchlist = useCallback(
    (player: DraftPlayer) => void toggleWatched(player.id, player.name),
    [toggleWatched]
  );
  const handleRemoveFromWatchlist = useCallback(
    (playerId: string) =>
      toggleWatched(
        playerId,
        watchlistItemsRef.current.find((item) => item.playerId === playerId)?.player?.name
      ),
    [toggleWatched]
  );

  // Memoized feed props (perf + stability)
  const feedPicks = useMemo(() => toFeedPicks(picks), [picks]);
  const lastPick = useMemo(() => {
    const made = picks.filter((pick) => !pick.isKeeper);
    const last = made.reduce<DraftPick | null>(
      (latest, pick) => (latest && latest.overall > pick.overall ? latest : pick),
      null
    );
    return last
      ? {
          overall: last.overall,
          playerName: last.player.name,
          teamName: last.member.teamName || last.member.displayName || 'This team',
        }
      : null;
  }, [picks]);
  const feedParticipants = useMemo(() => toFeedParticipants(participants), [participants]);
  const userMemberId = me?.id || '';
  const draftState = draft.draft;
  const draftStatus = isDraftBeforeStart(draftState?.status)
    ? 'SCHEDULED'
    : (draftState?.status ?? 'LOBBY');
  const totalRounds =
    draftState && draftState.totalPicks > 0 && participants.length > 0
      ? Math.ceil(draftState.totalPicks / participants.length)
      : 0;
  // Starters count per drafting team, never the league's maximum, as in the Players tab; drafted starters leave the pool, so they shift the baseline.
  const draftPositionLimits = draft.positionLimits;
  const vorpConfig = useMemo(
    () => ({
      teamCount: participants.length || 8,
      positionLimits: draftPositionLimits ?? undefined,
      alreadyDraftedCount: picks.length,
      draftedCountByLine: countDraftedByLine(picks.map((pick) => pick.player?.position)),
    }),
    [draftPositionLimits, participants.length, picks]
  );

  const notesByPlayerId = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of watchlistItems) {
      if (item.notes) map.set(String(item.playerId), item.notes);
    }
    return map;
  }, [watchlistItems]);

  const playersById = useMemo(
    () => new Map(playersList.map((player) => [player.id, player])),
    [playersList]
  );

  const playerDirectory = draft.playerDirectory;

  const hydratePickPlayer = useCallback(
    (raw: DraftPlayer | null | undefined): DraftPlayer | null => {
      if (!raw) return null;
      const hydrated = playerDirectory?.[String(raw.id)] ?? playersById.get(String(raw.id));
      return hydrated
        ? {
            ...hydrated,
            ...raw,
            statlyZScore: hydrated.statlyZScore ?? raw.statlyZScore,
            statlyZBreakdown: hydrated.statlyZBreakdown ?? raw.statlyZBreakdown,
            statlyZMissingCategories:
              hydrated.statlyZMissingCategories ?? raw.statlyZMissingCategories,
            byeRounds: hydrated.byeRounds ?? raw.byeRounds,
          }
        : raw;
    },
    [playerDirectory, playersById]
  );

  const myDraftedPlayers = useMemo(
    () =>
      picks
        .filter(
          (pick) =>
            (userMemberId && String(pick.member?.id ?? '') === String(userMemberId)) ||
            (userId && String(pick.member?.userId ?? '') === String(userId))
        )
        .map((pick) => hydratePickPlayer(pick.player))
        .filter((player): player is DraftPlayer => Boolean(player)),
    [hydratePickPlayer, picks, userId, userMemberId]
  );

  const rosterSlots = useMemo(
    () =>
      buildRosterSlots({
        positionLimits: draftPositionLimits,
        players: myDraftedPlayers,
        fallbackRosterSize: totalRounds,
      }),
    [draftPositionLimits, myDraftedPlayers, totalRounds]
  );

  const viewerLeagueTeamId = userMemberId || (userId ? `user:${userId}` : '');
  const leagueDraftedSquads = useMemo(() => {
    const byTeamId = new Map<string, DraftPlayer[]>();
    for (const participant of participants) {
      const teamId = String(participant.id || `user:${participant.userId}`);
      if (teamId) byTeamId.set(teamId, []);
    }
    if (viewerLeagueTeamId && !byTeamId.has(viewerLeagueTeamId)) {
      byTeamId.set(viewerLeagueTeamId, []);
    }
    for (const pick of picks) {
      const hydrated = hydratePickPlayer(pick.player);
      if (!hydrated) continue;
      const isViewerPick =
        (userMemberId && String(pick.member?.id ?? '') === String(userMemberId)) ||
        (userId && String(pick.member?.userId ?? '') === String(userId));
      const teamId = isViewerPick
        ? viewerLeagueTeamId
        : String(pick.member?.id || (pick.member?.userId ? `user:${pick.member.userId}` : ''));
      if (!teamId) continue;
      const squad = byTeamId.get(teamId) ?? [];
      squad.push(hydrated);
      byTeamId.set(teamId, squad);
    }
    return Array.from(byTeamId.entries()).map(([teamId, players]) => ({ teamId, players }));
  }, [hydratePickPlayer, participants, picks, userId, userMemberId, viewerLeagueTeamId]);

  const candidatePlayer = useMemo(() => {
    const candidateId =
      inspectedPlayerId ?? (comparedPlayerIds.length === 1 ? comparedPlayerIds[0] : null);
    if (!candidateId || draftedPlayerIds.includes(candidateId)) return null;
    return playersById.get(candidateId) ?? playerDirectory?.[String(candidateId)] ?? null;
  }, [comparedPlayerIds, draftedPlayerIds, inspectedPlayerId, playerDirectory, playersById]);

  // The same check the server makes of every pick, so a player it would refuse is not offered.
  const hasSpot = useMemo(() => {
    if (!draftPositionLimits) return () => true;
    const fits = createAutoPickRosterFit(
      draftPositionLimits,
      myDraftedPlayers.map((player) => player.position)
    );
    return (player: DraftPlayer) => fits(player.position);
  }, [draftPositionLimits, myDraftedPlayers]);

  const myQueuedPlayers = useMemo(
    () =>
      queuePlayerIds
        .map((id) => playersById.get(id))
        .filter((player): player is DraftPlayer => Boolean(player)),
    [playersById, queuePlayerIds]
  );

  const myWatchedPlayers = useMemo(
    () =>
      watchlistItems
        .filter((item) => !isAvoidWatchlistNote(item.notes))
        .map((item) => playersById.get(String(item.playerId)))
        .filter((player): player is DraftPlayer => Boolean(player)),
    [playersById, watchlistItems]
  );
  const statusTone =
    {
      SCHEDULED: 'bg-warning text-warning-foreground ring-1 ring-warning',
      LOBBY: 'bg-muted text-muted-foreground ring-1 ring-border',
      COUNTDOWN: 'bg-warning text-warning-foreground ring-1 ring-warning',
      LIVE: 'bg-status-live text-status-live-foreground ring-1 ring-status-live',
      PAUSED: 'bg-warning text-warning-foreground ring-1 ring-warning',
      COMPLETED: 'bg-success text-brand-bar-foreground ring-1 ring-success',
      CANCELLED: 'bg-destructive-soft text-destructive-text ring-1 ring-destructive-text',
    }[draftStatus] ?? 'bg-muted text-muted-foreground ring-1 ring-border';

  useEffect(() => {
    const leagueId = draft.draft?.leagueId;
    setLeagueContext(leagueId ?? null, draft.draft?.name);
    return () => setLeagueContext(null);
  }, [draft.draft?.leagueId, draft.draft?.name, setLeagueContext]);

  if (draft.isLoading) {
    return <DraftRoomLoadingScreen />;
  }

  if (draft.error) {
    return (
      <DraftRoomErrorScreen
        error={draft.error}
        onRetry={() => draft.forceRefresh()}
        onReload={() => window.location.reload()}
      />
    );
  }

  if (!draft.draft) {
    return <DraftRoomNotFoundScreen />;
  }

  const activeDraft = draft.draft;
  const isCompletedDraft = String(activeDraft.status).toUpperCase() === 'COMPLETED';
  const displayCurrentPick = isCompletedDraft
    ? Math.max(1, activeDraft.totalPicks)
    : activeDraft.currentPick;
  const hasPlaceholderDraftName =
    !activeDraft.name ||
    activeDraft.name === activeDraft.id ||
    activeDraft.name === `Draft ${activeDraft.id}`;
  const displayDraftTitle = hasPlaceholderDraftName ? 'League Draft' : activeDraft.name;
  const displayDraftSubtitle = isCompletedDraft
    ? `${displayCurrentPick} of ${activeDraft.totalPicks} picks finalised. Review your roster and every team in the archive.`
    : totalRounds > 0
      ? `Round ${activeDraft.round} of ${totalRounds}. Pick ${displayCurrentPick} of ${activeDraft.totalPicks}.`
      : `Pick ${displayCurrentPick} of ${activeDraft.totalPicks}.`;
  const timePerPick =
    activeDraft.settings?.timePerPick ??
    (activeDraft.settings as { pickSeconds?: number } | undefined)?.pickSeconds ??
    120;
  const leagueHistoryQuery = activeDraft.leagueId
    ? `?leagueId=${encodeURIComponent(activeDraft.leagueId)}`
    : '';
  const leagueHubHref = activeDraft.leagueId
    ? `/leagues/${encodeURIComponent(activeDraft.leagueId)}`
    : '/dashboard#leagues';
  const rosterHref = activeDraft.leagueId
    ? `/leagues/${encodeURIComponent(activeDraft.leagueId)}?tab=roster`
    : '/rosters';
  const historyHref = isCompletedDraft
    ? `/drafts/history/${encodeURIComponent(activeDraft.id)}${leagueHistoryQuery}`
    : activeDraft.leagueId
      ? `/drafts/history?leagueId=${encodeURIComponent(activeDraft.leagueId)}`
      : '/drafts/history';
  const historyLinkLabel = isCompletedDraft ? 'Review completed draft' : 'History';
  const draftBoardButton = (
    <button
      type="button"
      onClick={() => setIsDraftBoardOpen(true)}
      className={buttonStyles({ variant: 'outline', size: 'sm' })}
    >
      <LayoutGrid className="size-4" aria-hidden="true" />
      Draft board
    </button>
  );
  const filledRosterSlots = rosterSlots.filter((slot) => slot.player).length;
  const queuePanel = (
    <DraftQueue
      queue={queuePlayerIds}
      availablePlayers={playersList}
      onQueueUpdate={handleQueueUpdate}
      isLoading={isQueueMutationPending}
      onInspectPlayer={setInspectedPlayerId}
      comparedPlayerIds={comparedPlayerIds}
      onToggleCompare={handleToggleComparedPlayer}
      showAvailableList={!isPhone}
    />
  );
  const watchlistPanel = (
    <DraftWatchlist
      players={playersList}
      draftedPlayerIds={draftedPlayerIds}
      onDraftPlayer={(player) => {
        void handlePlayerSelectById(player.id);
      }}
      canDraft={canMakePick}
      hasSpot={hasSpot}
      watchlistItems={watchlistItems}
      onToggleQueue={handleToggleQueue}
      queuedPlayerIds={queuePlayerIds}
      pendingWatchlistPlayerIds={draft.pendingWatchlistPlayerIds}
      onRemoveFromWatchlist={handleRemoveFromWatchlist}
      isLoading={draft.isSaving}
      onInspectPlayer={setInspectedPlayerId}
      comparedPlayerIds={comparedPlayerIds}
      onToggleCompare={handleToggleComparedPlayer}
    />
  );
  const livePickData = toLivePickHeaderData(activeDraft, participants, picks, draft.liveState);
  const pickHeaderProps = {
    // No clock anchor renders as syncing; a stale anchor would keep counting.
    draftData: isBoardStale
      ? { ...livePickData, pickDeadlineAt: null, clock: undefined, clockReceivedAt: undefined }
      : livePickData,
    timePerPick,
    isYourTurn: Boolean(draft.isYourTurn),
    yourSlot,
    onAudioAlert: playPickAlert,
    canMakePick,
    onMakeOverduePick: isOwner ? draft.forceAutoPick : undefined,
  };
  const playerListProps = {
    players: filteredPlayers,
    allPlayers: playersList,
    totalPlayers: playersList.length,
    selectedCategories,
    categoryDirections,
    vorpConfig,
    referenceYear: draft.seasonYear,
    selection: {
      canMakePick,
      hasSpot,
      queuedPlayerIds: queuePlayerIds,
      watchedPlayerIds,
      notesByPlayerId,
      pendingWatchlistPlayerIds: draft.pendingWatchlistPlayerIds,
      isLoading: draft.isSaving,
    },
    filters: {
      searchQuery,
      onSearchChange: setSearchQuery,
      positionFilter,
      onPositionFilterChange: setPositionFilter,
      availablePositions,
      sortBy,
      onSortChange: setSortBy,
      statSeason: draft.statSeason,
      statSeasons: draft.statSeasons,
      onStatSeasonChange: (season) => {
        if (!isSeasonCachedLocally(playersList, season, draft.statSeasons)) {
          void draft.setStatSeason(season);
        }
      },
    },
    actions: {
      onPlayerSelect: handlePlayerSelect,
      onToggleQueue: handleToggleQueue,
      onToggleWatchlist: handleToggleWatchlist,
      onSaveWatchlistNote: draft.saveWatchlistNote,
    },
    onPuntedCategoriesChange: setPuntedCategories,
    emptyStateMessage: emptyPlayerMessage,
    inspectedPlayerId,
    onInspectedPlayerIdChange: setInspectedPlayerId,
    comparedPlayerIds,
    onComparedPlayerIdsChange: setComparedPlayerIds,
  } satisfies PlayerGridProps;
  // A finished draft has nobody left to pick, so a phone keeps only the squad and the picks.
  const phoneViews: { view: DraftPhoneView; count?: number }[] = isCompletedDraft
    ? [{ view: 'roster' }, { view: 'picks' }]
    : [
        { view: 'players' },
        { view: 'queue', count: queuePlayerIds.length },
        { view: 'watchlist', count: watchlistItems.length },
        { view: 'roster' },
        { view: 'picks' },
      ];
  const phoneView = phoneViews.some(({ view }) => view === pickedPhoneView)
    ? pickedPhoneView!
    : phoneViews[0].view;
  const pickFeedProps = {
    picks: feedPicks,
    participants: feedParticipants,
    userMemberId,
    watchlistPlayerIds: watchedPlayerIds,
    className: 'h-full min-h-0 border-0 shadow-none',
    timeZone: activeDraft.settings.timeZone,
  };
  const desktopPickFeed = (
    <PickFeed {...pickFeedProps} contentId={`pick-feed-content:${activeDraft.id}:desktop`} />
  );
  const mobilePickFeed = (
    <PickFeed {...pickFeedProps} contentId={`pick-feed-content:${activeDraft.id}:mobile`} />
  );

  // Beside the board, or on a phone under the strip, where a refusal shows however far the list has
  // been scrolled.
  const roomFeedback = (
    <div>
      {isBoardStale && activeDraft.status === 'LIVE' ? (
        <p
          role="status"
          aria-label="Pick availability"
          aria-live="polite"
          className="mt-4 border border-warning-text bg-card px-4 py-3 text-sm font-medium text-foreground max-md:sr-only"
        >
          Reconnecting. Picks are paused until the board is up to date.
        </p>
      ) : null}

      {!isCompletedDraft && draft.pickFeedback ? (
        <PickStatusBanner
          feedback={draft.pickFeedback}
          canRetry={canMakePick}
          onRetry={(playerId) => void handlePlayerSelectById(playerId)}
          onRefresh={() => {
            draft.dismissPickFeedback();
            void draft.forceRefresh();
          }}
          onDismiss={draft.dismissPickFeedback}
        />
      ) : null}

      {!isCompletedDraft ? (
        <DraftQueueFeedbackBanner
          feedback={queueMutationFeedback}
          isPending={isQueueMutationPending}
          announcement={queueAnnouncement}
          onRetry={() => void handleRetryQueueUpdate()}
          onDismiss={dismissQueueFeedback}
        />
      ) : null}

      {!isCompletedDraft && failedWatchlistChange ? (
        <WatchlistFeedbackBanner
          onRetry={() => void changeWatchlist(failedWatchlistChange)}
          onDismiss={() => setFailedWatchlistChange(null)}
        />
      ) : null}
    </div>
  );

  return (
    <DraftErrorBoundary>
      {confirmUnwatchDialog}
      <div data-draft-room className="ground-stone min-h-[calc(100vh-var(--draft-room-bar))]">
        {/* Connection Status */}
        <ConnectionStatus
          status={draft.connection.status}
          onRefresh={() => draft.forceRefresh()}
          liveUpdatesDown={draft.liveUpdatesDown}
          picksStillWork={!isBoardStale}
          onReload={() => window.location.reload()}
        />

        {isPhone ? (
          <DraftPhoneHeader
            {...pickHeaderProps}
            isStale={isBoardStale}
            views={phoneViews}
            view={phoneView}
            onViewChange={showPhoneView}
          >
            {roomFeedback}
          </DraftPhoneHeader>
        ) : null}

        <div className="mx-auto max-w-[2100px] space-y-4 pb-4 max-md:pb-3">
          {/* Draft Controls (for league owners) */}
          <DraftControls
            draftId={draftId}
            draftStatus={activeDraft.status}
            isLeagueOwner={isOwner}
            lastPick={lastPick}
            onStatusChange={() => draft.forceRefresh()}
          />

          {/* A realtime update can start the draft after a failed attempt; the failure is then stale. */}
          {draft.startFeedback && activeDraft.status !== 'LIVE' && !isCompletedDraft ? (
            <DraftStartFeedbackBanner
              message={draft.startFeedback.message}
              isSaving={draft.isSaving}
              onRetry={() => void draft.startDraft()}
              onDismiss={draft.dismissStartFeedback}
            />
          ) : null}

          {/* Draft Status Banner */}
          {activeDraft.status !== 'LIVE' && (
            <DraftStatusBanner
              status={draftStatus}
              // Only a commissioner may start early; the server refuses everyone else.
              onStartDraft={isOwner ? draft.startDraft : undefined}
              isLoading={draft.isSaving}
              startsAt={draft.draftReadiness?.scheduledStartAt}
              timeZone={activeDraft.settings.timeZone}
            />
          )}

          {/* Bloodsucker leagues: the lobby draw (BR-04b); it renders nothing in other formats. */}
          {draftStatus === 'SCHEDULED' && activeDraft.leagueId ? (
            <BloodsuckerDrawPanel
              leagueId={String(activeDraft.leagueId)}
              userId={userId}
              onSettled={refreshAfterDraw}
            />
          ) : null}

          {/* Draft Pick Header */}
          {isPhone ? null : <LivePickHeader {...pickHeaderProps} />}
          <PickAnnouncer picks={feedPicks} />
        </div>

        {/* Main Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[2100px] px-4 pb-6 sm:px-6 lg:px-8 outline-none"
        >
          {isCompletedDraft ? (
            <section
              aria-label="Draft complete next steps"
              className="border border-border bg-card p-5 text-foreground sm:p-6"
            >
              <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(36rem,48rem)] xl:items-end">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={`inline-flex px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${statusTone}`}
                    >
                      Completed
                    </span>
                    {draftBoardButton}
                  </div>
                  <h1 className="heading-section mt-4 text-foreground">Draft complete</h1>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                    All {activeDraft.totalPicks} picks are in for{' '}
                    {hasPlaceholderDraftName ? 'your league' : displayDraftTitle}. Choose where to
                    go next. The draft room stays below for you to look back on.
                  </p>
                  <p className="mt-3 text-sm font-medium text-foreground">
                    Your roster: {filledRosterSlots} of {rosterSlots.length} slots filled.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Link
                    href={leagueHubHref}
                    className={`rounded-cut border border-foreground bg-card p-4 text-left transition-colors hover:bg-muted ${focusOutline}`}
                  >
                    <span className="block text-sm font-semibold text-foreground">
                      Go back to league hub
                    </span>
                    <span className="mt-2 block text-xs leading-5 text-muted-foreground">
                      Return to league command, settings, fixtures, and season tools.
                    </span>
                  </Link>
                  <Link
                    href={historyHref}
                    className={`rounded-cut border border-product-ring bg-product-accent p-4 text-left text-product-accent-foreground transition-colors hover:border-product-ring hover:bg-product-accent/90 ${focusOutline}`}
                  >
                    <span className="block text-sm font-semibold">Review completed draft</span>
                    <span className="mt-2 block text-xs leading-5">
                      Open the final pick timeline, round tables, and every team result.
                    </span>
                  </Link>
                  <Link
                    href={rosterHref}
                    className={`rounded-cut border border-border bg-muted p-4 text-left transition-colors hover:bg-border ${focusOutline}`}
                  >
                    <span className="block text-sm font-semibold text-foreground">
                      Review my roster
                    </span>
                    <span className="mt-2 block text-xs leading-5 text-muted-foreground">
                      Inspect your drafted squad inside the league roster view.
                    </span>
                  </Link>
                </div>
              </div>
            </section>
          ) : (
            <section className="border border-border bg-card px-4 py-3 text-foreground max-md:py-1.5 max-md:pr-2 sm:px-5">
              <div className="flex flex-col gap-4 max-md:flex-row max-md:items-center max-md:justify-between max-md:gap-2 xl:flex-row xl:items-center xl:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3 max-md:gap-x-2 max-md:gap-y-1">
                    <span
                      className={` px-2.5 py-1 text-xs font-semibold uppercase tracking-wide max-md:hidden ${statusTone}`}
                    >
                      {draftStatus}
                    </span>
                    {activeDraft.leagueId ? (
                      <Link
                        href={leagueHubHref}
                        className={cn(
                          textLinkStyles,
                          'text-sm max-md:inline-flex max-md:min-h-11 max-md:items-center'
                        )}
                      >
                        {hasPlaceholderDraftName ? 'Your league' : displayDraftTitle}
                      </Link>
                    ) : (
                      <span className="text-sm font-semibold text-foreground">
                        {displayDraftTitle}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground max-md:hidden">
                    {displayDraftSubtitle}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {draftBoardButton}
                  <ClockSoundButton soundEnabled={soundEnabled} onToggle={toggleSound} />
                  {activeDraft.leagueId && activeDraft.status !== 'LIVE' ? (
                    <Link
                      href={`/drafts/practice?leagueId=${encodeURIComponent(String(activeDraft.leagueId))}`}
                      className={buttonStyles()}
                    >
                      Practice mock draft
                    </Link>
                  ) : null}
                  {activeDraft.leagueId ? (
                    <button
                      type="button"
                      onClick={() => openLeagueSocial({ view: 'chat' })}
                      className={buttonStyles({ className: 'max-md:hidden' })}
                    >
                      <MessagesSquare className="size-5" aria-hidden="true" />
                      League chat
                    </button>
                  ) : null}
                  <Link href={historyHref} className={buttonStyles()}>
                    {historyLinkLabel}
                  </Link>
                </div>
              </div>
            </section>
          )}

          {isPhone ? null : roomFeedback}

          {isPhone ? (
            <div ref={phonePanelRef} className="ground-white mt-3 bg-card text-foreground">
              {phoneView === 'players' ? null : (
                <div className="border border-border">
                  {phoneView === 'queue' ? queuePanel : null}
                  {phoneView === 'watchlist' ? watchlistPanel : null}
                  {phoneView === 'roster' ? (
                    <div className="space-y-3 p-3">
                      <SquadBuildAnalyzerPanel
                        draftedPlayers={myDraftedPlayers}
                        queuedPlayers={myQueuedPlayers}
                        watchlistPlayers={myWatchedPlayers}
                        categories={selectedCategories}
                        puntedCategories={puntedCategories}
                        categoryDirections={categoryDirections}
                        positionLimits={draftPositionLimits}
                        draftStatus={activeDraft.status}
                        candidatePlayer={candidatePlayer}
                        leagueSquads={leagueDraftedSquads}
                        viewerTeamId={viewerLeagueTeamId || null}
                        className="ground-white"
                      />
                      <RosterPanel rosterSlots={rosterSlots} />
                    </div>
                  ) : null}
                  {phoneView === 'picks' ? (
                    <>
                      <DraftComingUp
                        state={toDraftPickTrainStateFromHeaderData({
                          draftData: livePickData,
                          yourSlot,
                        })}
                      />
                      {mobilePickFeed}
                    </>
                  ) : null}
                </div>
              )}
              {/* Last, because its pinned players leave room for their bar at the foot of the page. */}
              {isCompletedDraft ? null : (
                <ResearchPhoneList
                  {...playerListProps}
                  isYourTurn={Boolean(draft.isYourTurn)}
                  listHidden={phoneView !== 'players'}
                />
              )}
            </div>
          ) : (
            <>
              <SquadBuildAnalyzerPanel
                draftedPlayers={myDraftedPlayers}
                queuedPlayers={myQueuedPlayers}
                watchlistPlayers={myWatchedPlayers}
                categories={selectedCategories}
                puntedCategories={puntedCategories}
                categoryDirections={categoryDirections}
                positionLimits={draftPositionLimits}
                draftStatus={activeDraft.status}
                candidatePlayer={candidatePlayer}
                leagueSquads={leagueDraftedSquads}
                viewerTeamId={viewerLeagueTeamId || null}
                className="ground-white mt-4"
              />
              <section
                aria-label={isCompletedDraft ? 'Completed draft background' : undefined}
                // The finished board stays readable (WCAG 1.4.3) but inert: the completion panel above is the way on.
                className={isCompletedDraft ? 'pointer-events-none select-none' : undefined}
                inert={isCompletedDraft ? true : undefined}
              >
                <section
                  aria-label="Draft board"
                  className="mt-6 grid min-h-[calc(100vh-24rem)] items-stretch gap-4 lg:grid-cols-[minmax(17rem,19rem)_minmax(0,1fr)] xl:min-h-[calc(100vh-20rem)] xl:grid-cols-[minmax(18rem,20rem)_minmax(0,1fr)_minmax(20rem,22rem)] 2xl:grid-cols-[20rem_minmax(0,1fr)_22rem]"
                >
                  <div className="lg:hidden">
                    <button
                      type="button"
                      onClick={() => setIsMobileRailOpen((open) => !open)}
                      aria-expanded={isMobileRailOpen}
                      aria-controls="mobile-draft-left-rail"
                      className={cn(
                        buttonStyles({ variant: 'outline', size: 'sm' }),
                        'w-full justify-between'
                      )}
                    >
                      <span>
                        {isMobileRailOpen ? 'Hide' : 'Show'} roster, queue ({queuePlayerIds.length})
                        &amp; watchlist ({watchlistItems.length})
                      </span>
                      <span aria-hidden="true">{isMobileRailOpen ? '−' : '+'}</span>
                    </button>
                  </div>

                  <div
                    id="mobile-draft-left-rail"
                    className={isMobileRailOpen ? 'block min-h-0' : 'hidden min-h-0 lg:block'}
                  >
                    <DraftLeftRail
                      draftStatus={activeDraft.status}
                      storageKey={`draft-left-rail:${activeDraft.id}:${userMemberId || userId}`}
                      rosterSlots={rosterSlots}
                      queueCount={queuePlayerIds.length}
                      watchlistCount={watchlistItems.length}
                      queuePanel={queuePanel}
                      watchlistPanel={watchlistPanel}
                      className="ground-white h-full min-h-[30rem] border-border bg-card text-foreground lg:sticky lg:top-[calc(var(--draft-room-bar)+1rem)] lg:max-h-[calc(100vh-var(--draft-room-bar)-2rem)]"
                    />
                  </div>

                  <div className="flex min-h-0 min-w-0 overflow-x-auto">
                    <PlayerGrid
                      {...playerListProps}
                      className="ground-white h-full min-h-[30rem] border-border bg-card text-foreground"
                    />
                  </div>

                  <aside className="hidden min-h-0 xl:block" aria-label="Desktop pick feed">
                    <div className="ground-white sticky top-[calc(var(--draft-room-bar)+1rem)] flex h-full min-h-[30rem] max-h-[calc(100vh-var(--draft-room-bar)-2rem)] flex-col overflow-hidden border border-border bg-card p-3 text-foreground">
                      {desktopPickFeed}
                    </div>
                  </aside>
                </section>
              </section>
            </>
          )}
        </main>

        {/* The pick feed toggle floats bottom-left: the league chat launcher owns bottom-right. A phone
            has both in its strip. */}
        {isPhone ? null : (
          <button
            type="button"
            onClick={() => setIsPickFeedOpen(true)}
            className={cn(
              buttonStyles({ variant: 'primary' }),
              'fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-[calc(1.5rem+env(safe-area-inset-left))] z-40 size-14 rounded-cut-float px-0 shadow-hard xl:hidden'
            )}
            aria-label="Open pick feed"
          >
            <svg
              aria-hidden="true"
              focusable="false"
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
              />
            </svg>
          </button>
        )}

        {/* Mobile Pick Feed Modal */}
        {isPickFeedOpen && !isPhone && (
          <div
            className="fixed inset-0 z-50 bg-overlay xl:hidden"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsPickFeedOpen(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsPickFeedOpen(false);
              }
            }}
          >
            <div
              ref={pickFeedDialogRef}
              className="ground-white absolute right-0 top-0 h-full w-80 overflow-y-auto max-w-full border-l border-border bg-card p-4 text-foreground shadow-hard"
              role="dialog"
              aria-modal="true"
              aria-labelledby="pickFeedTitle"
              tabIndex={-1}
            >
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsPickFeedOpen(false)}
                  className={cn(buttonStyles(), 'size-11 px-0')}
                  aria-label="Close pick feed"
                >
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>
              <div id="pickFeedTitle" className="sr-only">
                Pick feed
              </div>
              <div>{mobilePickFeed}</div>
            </div>
          </div>
        )}

        {isDraftBoardOpen ? (
          <LiveDraftBoardModal
            draft={activeDraft}
            participants={participants}
            picks={picks}
            positionLimits={draftPositionLimits}
            viewerUserId={userId}
            onClose={() => setIsDraftBoardOpen(false)}
          />
        ) : null}
      </div>
    </DraftErrorBoundary>
  );
}
