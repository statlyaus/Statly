'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import { formatRefusal, readRefusal } from '@/components/league/bloodsucker/bloodsuckerDisplay';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import { autoFillLineup, scorePlayersByStats } from '@/lib/leagues/lineupAutoFill';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import type { LineupAssignment, LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import { LineupField, type FieldTarget } from './LineupField';
import {
  FIELD_COLLAPSED_KEY,
  formatStat,
  groupSpots,
  normalizeSlots,
  revealRow,
  roundStateLabel,
  serialize,
  toAssignments,
  type MyTeamData,
  type SaveState,
  type Selection,
  type SquadPlayer,
} from './myTeamHelpers';
import {
  buildMyTeamSpots,
  canPlacePlayer,
  countLineupChanges,
  findAssignment,
  hasGameStarted,
  placePlayer,
  positionSuitsSlot,
  removeFromSpot,
  SLOT_GROUP_NAMES,
  summarizeLineup,
} from './myTeamLineup';
import {
  ActionButton,
  GroupRow,
  MatchupStrip,
  OpponentCell,
  PlayerCell,
  ReadinessRow,
  SlotBadge,
} from './MyTeamTableParts';

export function LeagueMyTeamPanel({
  leagueId,
  currentUserId,
  timeZone,
}: {
  leagueId: string;
  currentUserId?: string;
  /** The league's IANA timezone; the lineup lock time is shown in it. */
  timeZone?: string;
}): React.JSX.Element {
  const [requestedRound, setRequestedRound] = useState<string>('next');
  const [data, setData] = useState<MyTeamData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [assignments, setAssignments] = useState<LineupAssignment[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const [actionMessage, setActionMessage] = useState<{
    tone: 'done' | 'refused';
    text: string;
  } | null>(null);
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
  const now = useMemo(() => new Date(), [data]);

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
    () => new Map((data?.rosterPlayers ?? []).map((player) => [player.playerId, player])),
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

  const filled = useMemo(() => {
    if (!data || !editable) return null;
    const scores = data.playerStats
      ? scorePlayersByStats(data.playerStats.columns, data.playerStats.playersById)
      : new Map<string, number>();
    return autoFillLineup({
      assignments,
      spots,
      players: data.rosterPlayers.map((player) => ({
        playerId: player.playerId,
        position: player.position,
        available: !player.bye && !player.injury?.blocksSelection && !hasGameStarted(player, now),
        score: scores.get(player.playerId) ?? 0,
      })),
    }) as LineupAssignment[];
  }, [assignments, data, editable, now, spots]);
  const canFill = Boolean(filled && filled.length > assignments.length);
  // Position spots no fit bench player can fill (e.g. no ruck in the squad).
  const unfillableSlots = [
    ...new Set(
      spots
        .filter((spot) => spot.slot !== 'UTIL' && spot.slot !== 'INTERCHANGE')
        .filter(
          (spot) =>
            !(filled ?? assignments).some(
              (entry) => entry.slot === spot.slot && entry.slotIndex === spot.slotIndex
            )
        )
        .map((spot) => spot.slot)
    ),
  ];

  function handleFill() {
    if (filled) update(filled);
  }

  async function handleDrop(player: SquadPlayer) {
    if (!currentUserId) return;
    const confirmed = await confirm({
      title: `Drop ${player.name}?`,
      description: 'They go on waivers and leave your squad straight away.',
      confirmLabel: 'Drop player',
      tone: 'danger',
    });
    if (!confirmed) return;
    setActionMessage(null);
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/actions/${encodeURIComponent(currentUserId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actionType: 'DROP_PLAYER',
            details: { playerId: player.playerId },
          }),
        },
        currentUserId
      );
      if (!response.ok) {
        // NFR-5: a refused drop keeps its code (BITE_PENDING, BLOODSUCKER_WINDOW_OPEN, ...).
        const refusal = readRefusal(
          await response.json().catch(() => null),
          response.status,
          'The server did not say why.'
        );
        setActionMessage({ tone: 'refused', text: `Not dropped. ${formatRefusal(refusal)}` });
        return;
      }
      setActionMessage({ tone: 'done', text: `${player.name} dropped.` });
      setReloadKey((key) => key + 1);
    } catch {
      setActionMessage({
        tone: 'refused',
        text: formatRefusal({
          code: 'NETWORK_ERROR',
          message: 'Refresh to see whether the drop saved.',
        }),
      });
    }
  }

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

  /** The action cell for a lineup spot, following the ESPN/Yahoo Move → Here/Swap pattern. */
  function spotAction(spot: LineupFieldSpot, occupant: SquadPlayer | undefined, locked: boolean) {
    if (!editable) return null;
    if (locked) {
      return <span className="text-xs font-semibold text-muted-foreground">Locked</span>;
    }
    if (!selection) {
      return occupant ? (
        <ActionButton
          label="Move"
          ariaLabel={`Move ${occupant.name} from ${spot.label}`}
          onClick={() => setSelection({ kind: 'spot', spot, playerId: occupant.playerId })}
        />
      ) : (
        <ActionButton
          label="Add"
          ariaLabel={`Add a player to ${spot.label}`}
          onClick={() => setSelection({ kind: 'spot', spot, playerId: null })}
        />
      );
    }
    if (selection.kind === 'spot' && selection.spot.id === spot.id) {
      return (
        <span className="flex justify-end gap-1">
          {selection.playerId ? (
            <ActionButton
              label="Bench"
              ariaLabel={`Move ${selectionName ?? 'player'} to the bench`}
              onClick={() => update(removeFromSpot(assignments, spot))}
            />
          ) : null}
          <ActionButton label="Cancel" ariaLabel="Cancel" onClick={() => setSelection(null)} />
        </span>
      );
    }
    const movingPlayerId =
      selection.kind === 'bench' ? selection.playerId : (selection.playerId ?? null);
    if (!movingPlayerId) return null;
    if (!canPlacePlayer(assignments, movingPlayerId, spot, positionOf)) return null;
    return (
      <ActionButton
        tone="target"
        label={occupant ? 'Swap' : 'Here'}
        ariaLabel={
          occupant
            ? `Swap ${selectionName ?? 'player'} with ${occupant.name}`
            : `Move ${selectionName ?? 'player'} to ${spot.label}`
        }
        onClick={() => update(placePlayer(assignments, movingPlayerId, spot))}
      />
    );
  }

  function benchAction(player: SquadPlayer, locked: boolean) {
    if (!editable) return null;
    if (locked) {
      return <span className="text-xs font-semibold text-muted-foreground">Locked</span>;
    }
    if (!selection) {
      return (
        <ActionButton
          label="Add"
          ariaLabel={`Add ${player.name} to the lineup`}
          onClick={() => setSelection({ kind: 'bench', playerId: player.playerId })}
        />
      );
    }
    if (selection.kind === 'bench') {
      return selection.playerId === player.playerId ? (
        <ActionButton label="Cancel" ariaLabel="Cancel" onClick={() => setSelection(null)} />
      ) : null;
    }
    if (!positionSuitsSlot(player.position, selection.spot.slot)) return null;
    return (
      <ActionButton
        tone="target"
        label={selection.playerId ? 'Swap' : 'Here'}
        ariaLabel={
          selection.playerId
            ? `Swap ${selectionName ?? 'player'} with ${player.name}`
            : `Put ${player.name} in ${selection.spot.label}`
        }
        onClick={() => update(placePlayer(assignments, player.playerId, selection.spot))}
      />
    );
  }

  function toggleField() {
    setFieldCollapsed((current) => {
      try {
        window.localStorage.setItem(FIELD_COLLAPSED_KEY, String(!current));
      } catch {
        // Storage unavailable: the choice lasts for this visit only.
      }
      return !current;
    });
  }

  // Field view: the same moves as the list's Move → Here/Swap buttons, driven by taps.
  const movingPlayerId =
    selection?.kind === 'bench' ? selection.playerId : (selection?.playerId ?? null);

  function spotTargetFor(spot: LineupFieldSpot): FieldTarget {
    if (!editable || !selection || !movingPlayerId) return null;
    if (selection.kind === 'spot' && selection.spot.id === spot.id) return null;
    const occupant = findAssignment(assignments, spot);
    if (occupant && isPlayerLocked(occupant.playerId)) return null;
    if (!canPlacePlayer(assignments, movingPlayerId, spot, positionOf)) return null;
    return occupant ? 'swap' : 'here';
  }

  function tapSpot(spot: LineupFieldSpot) {
    if (!editable) return;
    if (selection?.kind === 'spot' && selection.spot.id === spot.id) {
      setSelection(null);
      return;
    }
    if (movingPlayerId && spotTargetFor(spot)) {
      update(placePlayer(assignments, movingPlayerId, spot));
      return;
    }
    const occupant = findAssignment(assignments, spot);
    if (occupant && isPlayerLocked(occupant.playerId)) return;
    setSelection({ kind: 'spot', spot, playerId: occupant?.playerId ?? null });
    revealRow(`[data-spot-id="${spot.id}"]`);
  }

  function benchTargetFor(player: SquadPlayer): FieldTarget {
    if (!editable || selection?.kind !== 'spot' || isPlayerLocked(player.playerId)) return null;
    if (!positionSuitsSlot(player.position, selection.spot.slot)) return null;
    return selection.playerId ? 'swap' : 'here';
  }

  function tapBench(player: SquadPlayer) {
    if (!editable) return;
    if (selection?.kind === 'bench' && selection.playerId === player.playerId) {
      setSelection(null);
      return;
    }
    if (selection?.kind === 'spot' && benchTargetFor(player)) {
      update(placePlayer(assignments, player.playerId, selection.spot));
      return;
    }
    if (isPlayerLocked(player.playerId)) return;
    setSelection({ kind: 'bench', playerId: player.playerId });
    revealRow(`[data-bench-id="${player.playerId}"]`);
  }

  /** A click anywhere on a table row acts like tapping that player on the field. */
  function handleRowClick(event: React.MouseEvent<HTMLElement>, action: () => void) {
    if ((event.target as HTMLElement).closest('button, a, input, select, label')) return;
    action();
  }

  const fieldGroups = groupSpots(spots);
  // Slot 4.5rem, player at least 11rem, opponent 8rem, 4.25rem per stat and a 10rem action column.
  // Minimum table widths; narrower screens scroll the stats while slot and player stay pinned.
  // Phones: slot 4.5rem, player 9rem, action 8rem. From sm: player 11rem, action 10rem and the
  // 8rem opponent column. Every stat column is 4.25rem.
  const tableMinWidthStyle = {
    '--table-min': `${4.5 + 9 + 8 + statColumns.length * 4.25}rem`,
    '--table-min-sm': `${4.5 + 11 + 10 + 8 + statColumns.length * 4.25}rem`,
  } as CSSProperties;
  const statsById = data?.playerStats?.playersById ?? {};
  const onFieldTotals = statColumns.map((column) => {
    if (column.format === 'percentage') return null;
    let total = 0;
    let counted = 0;
    for (const assignment of assignments) {
      if (assignment.slot === 'INTERCHANGE') continue;
      const value = statsById[assignment.playerId]?.values[column.key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        total += value;
        counted += 1;
      }
    }
    return counted > 0 ? total : null;
  });

  return (
    <section aria-labelledby="my-team-heading" className="space-y-4 pb-20 sm:pb-0">
      {confirmDialog}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2
            id="my-team-heading"
            className="font-display text-2xl font-bold leading-tight text-foreground"
          >
            My team
          </h2>
          <p className="text-sm text-muted-foreground">
            {data?.context
              ? [
                  `Round ${data.context.round}`,
                  data.context.aflRound ? `AFL Round ${data.context.aflRound}` : null,
                  data.context.opponent
                    ? `vs ${data.context.opponent.teamName}`
                    : 'No opponent set',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : data?.setupRequired
                ? 'Schedule pending'
                : ' '}
          </p>
        </div>
        {rounds.length > 0 && round !== null ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous round"
              disabled={roundIndex <= 0 || isLoading}
              onClick={() => goToRound(String(rounds[roundIndex - 1].round))}
              className={cn(buttonStyles(), 'size-11 px-0')}
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <label className="sr-only" htmlFor="my-team-round">
              Round
            </label>
            <select
              id="my-team-round"
              value={round}
              disabled={isLoading}
              onChange={(event) => goToRound(event.target.value)}
              className="h-11 rounded-md border border-border bg-card px-3 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
            >
              {rounds.map((entry) => (
                <option key={entry.round} value={entry.round}>
                  Round {entry.round} · {roundStateLabel(entry, now)}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Next round"
              disabled={roundIndex < 0 || roundIndex >= rounds.length - 1 || isLoading}
              onClick={() => goToRound(String(rounds[roundIndex + 1].round))}
              className={cn(buttonStyles(), 'size-11 px-0')}
            >
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
          </div>
        ) : null}
      </header>

      {loadError ? (
        <div role="alert" className="border border-border bg-card px-4 py-3 text-sm">
          <p className="font-semibold text-foreground">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className={buttonStyles({ className: 'mt-2' })}
          >
            Try again
          </button>
        </div>
      ) : null}

      {isLoading && !data ? (
        <p
          role="status"
          className="border border-border bg-card px-4 py-6 text-sm text-muted-foreground"
        >
          Loading your team…
        </p>
      ) : null}

      {data ? (
        <div className={`space-y-4 ${isLoading ? 'opacity-60' : ''}`} aria-busy={isLoading}>
          <section
            aria-label="Lineup readiness"
            className="overflow-hidden border border-border bg-card"
          >
            <MatchupStrip data={data} leagueId={leagueId} />
            <ReadinessRow
              data={data}
              summary={summary}
              selectedIds={selectedIds}
              editable={editable}
              saveState={saveState}
              dirty={dirty}
              outOfPosition={outOfPosition}
              firstEditableRound={firstEditableRound?.round ?? null}
              onFill={handleFill}
              canFill={canFill}
              unfillableSlots={editable ? unfillableSlots : []}
              onGoToRound={(value) => goToRound(String(value))}
              timeZone={timeZone}
            />
          </section>

          {actionMessage ? (
            <p
              role={actionMessage.tone === 'refused' ? 'alert' : 'status'}
              className={`text-sm ${actionMessage.tone === 'refused' ? 'font-semibold text-destructive-text' : 'text-foreground'}`}
            >
              {actionMessage.text}
            </p>
          ) : null}

          {data.rosterPlayers.length === 0 ? (
            <p className="border border-border bg-card px-4 py-4 text-sm text-muted-foreground">
              Your squad is empty. Players arrive through the draft, waivers and trades.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
                <div className="min-w-0 lg:sticky lg:top-20">
                  <LineupField
                    spots={spots}
                    assignments={assignments}
                    squadById={squadById}
                    bench={bench}
                    editable={editable}
                    selectedSpotId={selection?.kind === 'spot' ? selection.spot.id : null}
                    selectedBenchId={selection?.kind === 'bench' ? selection.playerId : null}
                    isLocked={isPlayerLocked}
                    spotTarget={spotTargetFor}
                    benchTarget={benchTargetFor}
                    onSpot={tapSpot}
                    onBench={tapBench}
                    collapsed={fieldCollapsed}
                    onToggleCollapsed={toggleField}
                  />
                </div>
                <div className="min-w-0 space-y-4">
                  <section
                    aria-labelledby="my-team-lineup-heading"
                    className="overflow-hidden border border-border bg-card"
                  >
                    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                      <h3
                        id="my-team-lineup-heading"
                        className="font-display text-lg font-bold leading-tight text-foreground"
                      >
                        Round {round} lineup
                      </h3>
                      {selection ? (
                        <p aria-live="polite" className="text-xs font-semibold text-foreground">
                          {selection.kind === 'bench'
                            ? `Placing ${selectionName ?? 'player'}: choose Here or Swap.`
                            : selection.playerId
                              ? `Moving ${selectionName ?? 'player'}: choose Here, Swap or Bench. Only spots they can play are offered.`
                              : `Filling ${selection.spot.label}: choose a bench player who can play ${selection.spot.slot}.`}
                        </p>
                      ) : null}
                    </header>
                    <div className="relative overflow-x-auto">
                      <table
                        className={cn(
                          tableStyles.table,
                          'min-w-[var(--table-min)] table-fixed sm:min-w-[var(--table-min-sm)]'
                        )}
                        style={tableMinWidthStyle}
                      >
                        <caption className="sr-only">Round {round} lineup by position</caption>
                        <TableHead statColumns={statColumns} />
                        {fieldGroups.map(({ slot, spots: groupSpotsList }, groupIndex) => (
                          <tbody
                            key={slot}
                            aria-label={SLOT_GROUP_NAMES[slot]}
                            className={groupIndex > 0 ? 'border-t-2 border-border' : undefined}
                          >
                            {slot === 'INTERCHANGE' ? (
                              <GroupRow
                                label="Interchange · steps in if a starter doesn't play"
                                statCount={statColumns.length}
                              />
                            ) : null}
                            {groupSpotsList.map((spot) => {
                              const assignment = findAssignment(assignments, spot);
                              const player = assignment
                                ? squadById.get(assignment.playerId)
                                : undefined;
                              const locked = assignment
                                ? isPlayerLocked(assignment.playerId)
                                : false;
                              const isSelected =
                                selection?.kind === 'spot' && selection.spot.id === spot.id;
                              return (
                                <tr
                                  key={spot.id}
                                  aria-label={`${spot.label}: ${player?.name ?? 'empty'}`}
                                  data-spot-id={spot.id}
                                  onClick={(event) => handleRowClick(event, () => tapSpot(spot))}
                                  className={cn(
                                    tableStyles.row,
                                    'h-14',
                                    editable && 'cursor-pointer',
                                    isSelected && 'bg-accent'
                                  )}
                                >
                                  <td
                                    className={cn(
                                      tableStyles.td,
                                      'sticky left-0 z-10 py-0 pl-4 pr-2',
                                      isSelected ? 'bg-accent' : 'bg-card'
                                    )}
                                  >
                                    <SlotBadge spot={spot} />
                                  </td>
                                  <td
                                    className={cn(
                                      tableStyles.td,
                                      'sticky left-[4.5rem] z-10 py-1.5 pl-0 pr-2 shadow-[1px_0_0_0_var(--border)]',
                                      isSelected ? 'bg-accent' : 'bg-card'
                                    )}
                                  >
                                    {player ? (
                                      <PlayerCell
                                        player={player}
                                        locked={locked}
                                        outOfPosition={
                                          positionSuitsSlot(player.position, spot.slot)
                                            ? null
                                            : spot.slot
                                        }
                                      />
                                    ) : assignment ? (
                                      <span className="text-sm text-muted-foreground">
                                        Player no longer in squad
                                      </span>
                                    ) : (
                                      <span className="text-sm font-semibold text-warning-text">
                                        Empty
                                      </span>
                                    )}
                                  </td>
                                  <td className={cn(tableStyles.td, 'whitespace-nowrap px-2 py-0')}>
                                    {spotAction(spot, player, locked)}
                                  </td>
                                  <td
                                    className={cn(
                                      tableStyles.td,
                                      'hidden whitespace-nowrap px-3 py-0 sm:table-cell'
                                    )}
                                  >
                                    {player ? (
                                      <OpponentCell player={player} locked={locked} />
                                    ) : null}
                                  </td>
                                  {statColumns.map((column) => (
                                    <td
                                      key={column.key}
                                      className={cn(
                                        tableStyles.td,
                                        tableStyles.number,
                                        'whitespace-nowrap px-3 py-0 text-sm text-foreground last:pr-4'
                                      )}
                                    >
                                      {player
                                        ? formatStat(statsById[player.playerId]?.values[column.key])
                                        : ''}
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        ))}
                        {statColumns.length > 0 ? (
                          <tfoot>
                            <tr className="border-t-2 border-border bg-muted text-sm">
                              <th
                                scope="row"
                                colSpan={2}
                                className={cn(
                                  tableStyles.td,
                                  'sticky left-0 z-10 bg-muted py-2 text-left font-semibold text-foreground shadow-[1px_0_0_0_var(--border)]'
                                )}
                              >
                                On-field total
                              </th>
                              <td />
                              <td className="hidden sm:table-cell" />
                              {onFieldTotals.map((total, index) => (
                                <td
                                  key={statColumns[index].key}
                                  className={cn(
                                    tableStyles.td,
                                    tableStyles.number,
                                    'whitespace-nowrap px-3 py-2.5 font-bold text-foreground last:pr-4'
                                  )}
                                >
                                  {total === null ? '–' : formatStat(Math.round(total * 10) / 10)}
                                </td>
                              ))}
                            </tr>
                          </tfoot>
                        ) : null}
                      </table>
                    </div>
                  </section>

                  <section
                    aria-labelledby="my-team-bench-heading"
                    className="overflow-hidden border border-border bg-card"
                  >
                    <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
                      <h3
                        id="my-team-bench-heading"
                        className="font-display text-lg font-bold leading-tight text-foreground"
                      >
                        Bench
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {bench.length} of {data.rosterPlayers.length} in squad · bench players
                        don&apos;t score
                      </p>
                    </header>
                    {bench.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-muted-foreground">
                        Every squad player is in this lineup.
                      </p>
                    ) : (
                      <div className="relative overflow-x-auto">
                        <table
                          className={cn(
                            tableStyles.table,
                            'min-w-[var(--table-min)] table-fixed sm:min-w-[var(--table-min-sm)]'
                          )}
                          style={tableMinWidthStyle}
                        >
                          <caption className="sr-only">
                            Bench players not in the Round {round} lineup
                          </caption>
                          <TableHead statColumns={statColumns} />
                          <tbody>
                            {bench.map((player) => {
                              const locked = hasGameStarted(player, now);
                              const isSelected =
                                selection?.kind === 'bench' &&
                                selection.playerId === player.playerId;
                              return (
                                <tr
                                  key={player.playerId}
                                  aria-label={`Bench: ${player.name}`}
                                  data-bench-id={player.playerId}
                                  onClick={(event) => handleRowClick(event, () => tapBench(player))}
                                  className={cn(
                                    tableStyles.row,
                                    'h-14',
                                    editable && 'cursor-pointer',
                                    isSelected && 'bg-accent'
                                  )}
                                >
                                  <td
                                    className={cn(
                                      tableStyles.td,
                                      'sticky left-0 z-10 py-0 pl-4 pr-2',
                                      isSelected ? 'bg-accent' : 'bg-card'
                                    )}
                                  >
                                    <span className="inline-flex h-7 w-12 items-center justify-center rounded border border-border text-[0.75rem] font-bold text-muted-foreground">
                                      BN
                                    </span>
                                  </td>
                                  <td
                                    className={cn(
                                      tableStyles.td,
                                      'sticky left-[4.5rem] z-10 py-1.5 pl-0 pr-2 shadow-[1px_0_0_0_var(--border)]',
                                      isSelected ? 'bg-accent' : 'bg-card'
                                    )}
                                  >
                                    <PlayerCell player={player} locked={locked} />
                                  </td>
                                  <td className={cn(tableStyles.td, 'whitespace-nowrap px-2 py-0')}>
                                    <span className="flex items-center gap-1">
                                      {benchAction(player, locked)}
                                      {!selection ? (
                                        <button
                                          type="button"
                                          onClick={() => void handleDrop(player)}
                                          aria-label={`Drop ${player.name}`}
                                          className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-destructive-text hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
                                        >
                                          Drop
                                        </button>
                                      ) : null}
                                    </span>
                                  </td>
                                  <td
                                    className={cn(
                                      tableStyles.td,
                                      'hidden whitespace-nowrap px-3 py-0 sm:table-cell'
                                    )}
                                  >
                                    <OpponentCell player={player} locked={locked} />
                                  </td>
                                  {statColumns.map((column) => (
                                    <td
                                      key={column.key}
                                      className={cn(
                                        tableStyles.td,
                                        tableStyles.number,
                                        'whitespace-nowrap px-3 py-0 text-sm text-foreground last:pr-4'
                                      )}
                                    >
                                      {formatStat(statsById[player.playerId]?.values[column.key])}
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </>
          )}

          {dirty ? (
            <div
              role="region"
              aria-label="Unconfirmed changes"
              className="sticky bottom-3 z-20 mr-16 flex flex-wrap items-center justify-between gap-3 border-2 border-brand-bar bg-card px-4 py-3"
            >
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  {changeCount} {changeCount === 1 ? 'change' : 'changes'} to confirm
                </p>
                {saveState.kind === 'error' ? (
                  <p role="alert" className="text-xs font-semibold text-destructive-text">
                    Not saved: {saveState.message}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Round {round} keeps its current team until you confirm.
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDiscard}
                  disabled={saveState.kind === 'saving'}
                  className={buttonStyles()}
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => void save(assignments)}
                  disabled={saveState.kind === 'saving'}
                  className={buttonStyles({ variant: 'primary' })}
                >
                  {saveState.kind === 'saving' ? 'Saving…' : 'Confirm lineup'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function TableHead({ statColumns }: { statColumns: LeaguePlayerStatDatasetDto['columns'] }) {
  return (
    <thead>
      <tr className={cn(tableStyles.headRow, 'bg-muted')}>
        <th
          scope="col"
          className={cn(tableStyles.th, 'sticky left-0 z-10 w-[4.5rem] bg-muted py-2 pl-4 pr-2')}
        >
          Slot
        </th>
        <th
          scope="col"
          className={cn(
            tableStyles.th,
            'sticky left-[4.5rem] z-10 bg-muted py-2 pl-0 pr-2 shadow-[1px_0_0_0_var(--border)]'
          )}
        >
          Player
        </th>
        <th scope="col" className={cn(tableStyles.th, 'w-32 px-2 py-2 sm:w-40')}>
          <span className="sr-only">Action</span>
        </th>
        <th
          scope="col"
          className={cn(tableStyles.th, 'hidden w-32 whitespace-nowrap px-3 py-2 sm:table-cell')}
        >
          Opp
        </th>
        {statColumns.map((column) => (
          <th
            key={column.key}
            scope="col"
            className={cn(
              tableStyles.th,
              tableStyles.number,
              'w-[4.25rem] whitespace-nowrap px-3 py-2 last:pr-4'
            )}
          >
            <abbr title={`${column.label}, season average per game`} className="no-underline">
              {column.shortLabel}
            </abbr>
          </th>
        ))}
      </tr>
    </thead>
  );
}
