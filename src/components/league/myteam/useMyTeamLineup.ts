'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { LineupAssignment } from '../matchups/lineupBuilderTypes';
import { usePageData } from '../usePageData';
import { readRoundChoice, writeRoundChoice } from '../roundChoice';
import {
  TEAM_VIEW_KEY,
  type TeamView,
  type MyTeamData,
  normalizeSlots,
  type SaveState,
  type ViewedTeam,
  type Selection,
  serialize,
  toAssignments,
} from './myTeamHelpers';
import {
  buildMyTeamSpots,
  countLineupChanges,
  hasGameStarted,
  overlayMoves,
  positionSuitsSlot,
  summarizeLineup,
} from './myTeamLineup';

import { useLineupAutoFill } from './useLineupAutoFill';
import { useSquadDrop } from './useSquadDrop';

const toPlacement = ({ playerId, slot, slotIndex }: LineupAssignment) => ({
  playerId,
  slot,
  slotIndex,
});

function readTeamView(): TeamView {
  if (typeof window === 'undefined') return 'field';
  try {
    return window.localStorage.getItem(TEAM_VIEW_KEY) === 'list' ? 'list' : 'field';
  } catch {
    return 'field';
  }
}

const roundInUrl = () => String(readRoundChoice().round ?? 'next');

const isOpen = (data: MyTeamData | null): boolean =>
  data?.context?.lockState === 'OPEN' || data?.context?.lockState === 'PUBLISHED_PENDING';

/** Loads one round's lineup, tracks unconfirmed changes and saves what the owner confirms. */
export function useMyTeamLineup({
  leagueId,
  currentUserId,
  timeZone,
  viewedTeam,
  onUnsavedChange,
  initialData: pageData,
}: {
  leagueId: string;
  currentUserId?: string;
  timeZone?: string;
  /** Leave it out for the viewer's own team. */
  viewedTeam?: ViewedTeam;
  /** Told how many changes are not confirmed, so the league page can ask before leaving. */
  onUnsavedChange?: (changes: number) => void;
  /** The round in the address, read with the page. Without it the panel asks for it. */
  initialData?: MyTeamData | null;
}) {
  const initialData = usePageData(pageData);
  const [requestedRound, setRequestedRound] = useState<string>(roundInUrl);
  // A link or Back can change the address while the panel stays open. The league page has already asked
  // about unconfirmed changes by then.
  const search = useSearchParams()?.toString();
  useEffect(() => setRequestedRound(roundInUrl()), [search]);
  const [data, setData] = useState<MyTeamData | null>(initialData);
  // The round the page's own data answers, until another is asked for.
  const answeredRoundRef = useRef(initialData ? requestedRound : null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(initialData === null);
  const [assignments, setAssignments] = useState<LineupAssignment[]>(() =>
    toAssignments(initialData?.players ?? [])
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [reloadKey, setReloadKey] = useState(0);
  // Remembered per browser, which the server cannot read.
  const [teamView, setTeamView] = useState<TeamView>(() =>
    initialData ? 'field' : readTeamView()
  );
  useEffect(() => setTeamView(readTeamView()), []);
  /** The player whose numbers are beside the field. */
  const [focusedPlayerId, setFocusedPlayerId] = useState<string | null>(null);
  /** The lineup as saved, or the default the team gets if nothing changes. */
  const [baseline, setBaseline] = useState<LineupAssignment[]>(assignments);
  const saveControllerRef = useRef<AbortController | null>(null);
  /** Unconfirmed moves as they stand now, for a reload that must not lose them. */
  const movesRef = useRef<{
    round: number;
    base: LineupAssignment[];
    assignments: LineupAssignment[];
  } | null>(null);
  /** Set for a reload that keeps those moves, with what to tell the owner afterwards. */
  const keepMovesRef = useRef<{ message?: string } | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [data]);

  const viewedMemberId = viewedTeam?.memberId;
  useEffect(() => {
    if (answeredRoundRef.current === requestedRound && reloadKey === 0) return;
    answeredRoundRef.current = null;
    const controller = new AbortController();
    const team = viewedMemberId ? `?memberId=${encodeURIComponent(viewedMemberId)}` : '';
    const failed = viewedMemberId
      ? 'This team could not be loaded.'
      : 'Your team could not be loaded.';
    setIsLoading(true);
    setLoadError(null);
    setSelection(null);
    authenticatedFetch(
      `/api/leagues/${encodeURIComponent(leagueId)}/lineups/${requestedRound}${team}`,
      { signal: controller.signal },
      currentUserId
    )
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: MyTeamData;
          error?: string;
        } | null;
        if (!response.ok || !payload?.success || !payload.data) {
          throw new Error(payload?.error ?? failed);
        }
        const next = payload.data;
        const nextAssignments = toAssignments(next.players ?? []);
        // The default lineup applies automatically; only changes need confirming.
        setData(next);
        setBaseline(nextAssignments);
        const keep = keepMovesRef.current;
        const moves = movesRef.current;
        keepMovesRef.current = null;
        if (keep && moves && moves.round === next.requestedRound && isOpen(next)) {
          const squad = new Map((next.rosterPlayers ?? []).map((row) => [row.playerId, row]));
          const lockedIds = new Set(
            nextAssignments.flatMap((entry) => (entry.lockedAt ? [entry.playerId] : []))
          );
          setAssignments(
            overlayMoves({
              base: moves.base,
              moves: moves.assignments,
              saved: nextAssignments,
              inSquad: (playerId) => squad.has(playerId),
              isLocked: (playerId) => {
                const player = squad.get(playerId);
                return (
                  lockedIds.has(playerId) || (player ? hasGameStarted(player, new Date()) : false)
                );
              },
            })
          );
        } else {
          setAssignments(nextAssignments);
        }
        setSaveState(keep?.message ? { kind: 'error', message: keep.message } : { kind: 'idle' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : failed);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [leagueId, currentUserId, requestedRound, reloadKey, viewedMemberId]);

  const spots = useMemo(
    () => (data ? buildMyTeamSpots(normalizeSlots(data.lineupSlots), data.interchangeSlots) : []),
    [data]
  );
  const squadById = useMemo(
    () =>
      new Map(
        [
          ...(data?.departedPlayers ?? []).map((player) => ({ ...player, departed: true })),
          ...(data?.rosterPlayers ?? []),
        ].map((player) => [player.playerId, player])
      ),
    [data]
  );
  const lockState = data?.context?.lockState ?? null;
  const editable = !viewedTeam && isOpen(data);
  const round = data?.requestedRound ?? null;
  const summary = summarizeLineup(assignments, spots);
  const selectedIds = new Set(assignments.map((assignment) => assignment.playerId));
  const bench = (data?.rosterPlayers ?? []).filter((player) => !selectedIds.has(player.playerId));
  const statColumns = data?.playerStats?.columns ?? [];
  const dirty = editable && serialize(assignments) !== serialize(baseline);
  const changeCount = dirty ? countLineupChanges(baseline, assignments) : 0;
  useEffect(() => {
    movesRef.current = dirty && round !== null ? { round, base: baseline, assignments } : null;
    onUnsavedChange?.(changeCount);
  }, [assignments, baseline, changeCount, dirty, onUnsavedChange, round]);
  useEffect(() => () => onUnsavedChange?.(0), [onUnsavedChange]);

  const positionOf = useCallback(
    (playerId: string) => squadById.get(playerId)?.position ?? null,
    [squadById]
  );
  const outOfPosition = assignments.filter((assignment) => {
    const player = squadById.get(assignment.playerId);
    return player ? !positionSuitsSlot(player.position, assignment.slot) : false;
  }).length;

  const isPlayerLocked = useCallback(
    (playerId: string) => {
      const assignment = assignments.find((entry) => entry.playerId === playerId);
      if (assignment?.lockedAt) return true;
      const squadPlayer = squadById.get(playerId);
      return squadPlayer ? hasGameStarted(squadPlayer, now) : false;
    },
    [assignments, squadById, now]
  );

  const save = useCallback(
    async (next: readonly LineupAssignment[]) => {
      if (!editable || round === null) return;
      saveControllerRef.current?.abort();
      const controller = new AbortController();
      saveControllerRef.current = controller;
      setSaveState({ kind: 'saving' });
      try {
        const response = await authenticatedFetch(
          `/api/leagues/${encodeURIComponent(leagueId)}/lineups/${round}`,
          {
            method: 'PATCH',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              players: next.map(toPlacement),
              base: baseline.map(toPlacement),
            }),
          },
          currentUserId
        );
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: { players?: MyTeamData['players'] } | null;
          error?: string;
          code?: string;
          details?: string[];
        } | null;
        if (payload?.code === 'LINEUP_CHANGED' || payload?.code === 'INVALID_LINEUP') {
          // The lineup, squad or locks moved on since this page loaded. Load them as they are now and
          // keep the moves that still work on top, for the owner to check.
          if (controller.signal.aborted) return;
          const message = payload.details?.join(' ') || 'Save failed.';
          setSaveState({ kind: 'error', message });
          keepMovesRef.current = { message };
          setReloadKey((key) => key + 1);
          return;
        }
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.details?.join(' ') || payload?.error || 'Save failed.');
        }
        // Show what the server stored (it keeps locked players where they were), never what we sent.
        let storedPlayers = payload.data?.players;
        if (!Array.isArray(storedPlayers)) {
          const reload = await authenticatedFetch(
            `/api/leagues/${encodeURIComponent(leagueId)}/lineups/${round}`,
            { signal: controller.signal },
            currentUserId
          );
          const reloaded = (await reload.json().catch(() => null)) as {
            success?: boolean;
            data?: MyTeamData;
          } | null;
          storedPlayers = reloaded?.data?.players;
          if (!reload.ok || !reloaded?.success || !Array.isArray(storedPlayers)) {
            // Saved, but unseen: reload the whole panel, which reports its own load error.
            if (!controller.signal.aborted) setReloadKey((key) => key + 1);
            return;
          }
        }
        if (controller.signal.aborted) return;
        const stored = toAssignments(storedPlayers);
        setBaseline(stored);
        setAssignments(stored);
        setData((current) => (current ? { ...current, savedRound: round } : current));
        setSaveState({ kind: 'saved', at: new Date() });
      } catch (error) {
        if (controller.signal.aborted) return;
        setSaveState({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Save failed.',
        });
      }
    },
    [baseline, currentUserId, editable, leagueId, round]
  );

  /** Saving shows what the server stored, which would wipe a move made while it runs. */
  const isSaving = saveState.kind === 'saving';

  function update(next: LineupAssignment[]) {
    if (isSaving) return;
    setAssignments(next);
    setSelection(null);
    if (saveState.kind === 'error') setSaveState({ kind: 'idle' });
  }

  const lineupHeadingRef = useRef<HTMLHeadingElement>(null);
  /** For a button that goes away once pressed: the keyboard carries on from the lineup. */
  const focusLineup = () => lineupHeadingRef.current?.focus({ preventScroll: true });
  useEffect(() => {
    // The Confirm bar has gone by now. Anyone already working elsewhere on the page is left there.
    if (saveState.kind === 'saved' && document.activeElement === document.body) focusLineup();
  }, [saveState]);

  function handleDiscard() {
    focusLineup();
    keepMovesRef.current = null;
    setAssignments(baseline);
    setSelection(null);
    setSaveState({ kind: 'idle' });
  }

  function openRound(value: string) {
    keepMovesRef.current = null;
    setRequestedRound(value);
    writeRoundChoice({ round: Number(value) });
  }

  function goToRound(value: string) {
    if (!dirty) {
      openRound(value);
      return;
    }
    void confirm({
      title: 'Leave without confirming?',
      description: 'Your lineup changes for this round haven’t been confirmed.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    }).then((discard) => {
      if (discard) openRound(value);
    });
  }

  const { filled, canFill, replaced, noFitSlots } = useLineupAutoFill({
    data,
    editable,
    assignments,
    spots,
    now,
    isPlayerLocked,
  });

  function applyLineup(next: LineupAssignment[] | null) {
    if (!next) return;
    focusLineup();
    update(next);
  }
  const handleFill = () => applyLineup(filled);
  const handleReplace = () => applyLineup(replaced);
  const { actionMessage, handleDrop } = useSquadDrop({
    leagueId,
    currentUserId,
    confirm,
    onDropped: () => {
      keepMovesRef.current = {};
      setReloadKey((key) => key + 1);
    },
  });

  const rounds = data?.rounds ?? [];
  const roundIndex = rounds.findIndex((entry) => entry.round === round);
  const firstEditableRound = rounds.find(
    (entry) => entry.lockState === 'OPEN' || entry.lockState === 'PUBLISHED_PENDING'
  );
  const selectionName =
    selection?.kind === 'bench'
      ? squadById.get(selection.playerId)?.name
      : selection?.playerId
        ? squadById.get(selection.playerId)?.name
        : null;

  return {
    leagueId,
    currentUserId,
    timeZone,
    viewedTeam,
    requestedRound,
    setRequestedRound,
    data,
    setData,
    loadError,
    setLoadError,
    isLoading,
    setIsLoading,
    assignments,
    setAssignments,
    selection,
    setSelection,
    saveState,
    isSaving,
    setSaveState,
    actionMessage,
    reloadKey,
    setReloadKey,
    teamView,
    setTeamView,
    focusedPlayerId,
    setFocusedPlayerId,
    baseline,
    setBaseline,
    confirm,
    confirmDialog,
    now,
    spots,
    squadById,
    lockState,
    editable,
    round,
    summary,
    selectedIds,
    bench,
    statColumns,
    dirty,
    changeCount,
    positionOf,
    outOfPosition,
    isPlayerLocked,
    rounds,
    roundIndex,
    firstEditableRound,
    selectionName,
    update,
    handleDiscard,
    goToRound,
    handleFill,
    handleReplace,
    handleDrop,
    filled,
    canFill,
    canReplace: replaced !== null,
    lineupHeadingRef,
    noFitSlots,
    save,
  };
}

export type MyTeamLineupState = ReturnType<typeof useMyTeamLineup>;
