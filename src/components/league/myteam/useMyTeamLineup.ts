'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { LineupAssignment } from '../matchups/lineupBuilderTypes';
import {
  FIELD_COLLAPSED_KEY,
  type MyTeamData,
  normalizeSlots,
  type SaveState,
  type Selection,
  serialize,
  toAssignments,
} from './myTeamHelpers';
import {
  buildMyTeamSpots,
  countLineupChanges,
  hasGameStarted,
  positionSuitsSlot,
  summarizeLineup,
} from './myTeamLineup';

import { useLineupAutoFill } from './useLineupAutoFill';
import { useSquadDrop } from './useSquadDrop';

/** Loads one round's lineup, tracks unconfirmed changes and saves what the owner confirms. */
export function useMyTeamLineup({
  leagueId,
  currentUserId,
  timeZone,
}: {
  leagueId: string;
  currentUserId?: string;
  timeZone?: string;
}) {
  const [requestedRound, setRequestedRound] = useState<string>('next');
  const [data, setData] = useState<MyTeamData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [assignments, setAssignments] = useState<LineupAssignment[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [reloadKey, setReloadKey] = useState(0);
  // Phones can fold the field away; remembered per browser. The panel renders client-side after
  // loading, so reading storage up front cannot cause a hydration mismatch.
  const [fieldCollapsed, setFieldCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(FIELD_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  /** The lineup as saved, or the default the team gets if nothing changes. */
  const [baseline, setBaseline] = useState<LineupAssignment[]>([]);
  const saveControllerRef = useRef<AbortController | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [data]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);
    setSelection(null);
    authenticatedFetch(
      `/api/leagues/${encodeURIComponent(leagueId)}/lineups/${requestedRound}`,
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
          throw new Error(payload?.error ?? 'Your team could not be loaded.');
        }
        const next = payload.data;
        const nextAssignments = toAssignments(next.players ?? []);
        // The default lineup applies automatically; only changes need confirming.
        setData(next);
        setBaseline(nextAssignments);
        setAssignments(nextAssignments);
        setSaveState({ kind: 'idle' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : 'Your team could not be loaded.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [leagueId, currentUserId, requestedRound, reloadKey]);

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
  const editable = lockState === 'OPEN' || lockState === 'PUBLISHED_PENDING';
  const round = data?.requestedRound ?? null;
  const summary = summarizeLineup(assignments, spots);
  const selectedIds = new Set(assignments.map((assignment) => assignment.playerId));
  const bench = (data?.rosterPlayers ?? []).filter((player) => !selectedIds.has(player.playerId));
  const statColumns = data?.playerStats?.columns ?? [];
  const dirty = editable && serialize(assignments) !== serialize(baseline);
  const changeCount = dirty ? countLineupChanges(baseline, assignments) : 0;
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
              players: next.map(({ playerId, slot, slotIndex }) => ({ playerId, slot, slotIndex })),
            }),
          },
          currentUserId
        );
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: { players?: MyTeamData['players'] } | null;
          error?: string;
          details?: string[];
        } | null;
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
    [currentUserId, editable, leagueId, round]
  );

  // Leaving with unconfirmed changes would lose them.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function update(next: LineupAssignment[]) {
    setAssignments(next);
    setSelection(null);
    if (saveState.kind === 'error') setSaveState({ kind: 'idle' });
  }

  function handleDiscard() {
    setAssignments(baseline);
    setSelection(null);
    setSaveState({ kind: 'idle' });
  }

  function goToRound(value: string) {
    if (!dirty) {
      setRequestedRound(value);
      return;
    }
    void confirm({
      title: 'Leave without confirming?',
      description: 'Your lineup changes for this round haven’t been confirmed.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    }).then((discard) => {
      if (discard) setRequestedRound(value);
    });
  }

  const { filled, canFill, unfillableSlots } = useLineupAutoFill({
    data,
    editable,
    assignments,
    spots,
    now,
  });

  function handleFill() {
    if (filled) update(filled);
  }
  const { actionMessage, handleDrop } = useSquadDrop({
    leagueId,
    currentUserId,
    confirm,
    onDropped: () => setReloadKey((key) => key + 1),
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
    setSaveState,
    actionMessage,
    reloadKey,
    setReloadKey,
    fieldCollapsed,
    setFieldCollapsed,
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
    handleDrop,
    filled,
    canFill,
    unfillableSlots,
    save,
  };
}

export type MyTeamLineupState = ReturnType<typeof useMyTeamLineup>;
