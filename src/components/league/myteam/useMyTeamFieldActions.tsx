'use client';

import type { CSSProperties } from 'react';
import { focusOutline } from '@/components/ui/controlStyles';
import { sumOnFieldAverages } from '@/lib/leagues/lineupTotals';
import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import type { FieldTarget } from './lineupFieldTokens';
import { groupSpots, TEAM_VIEW_KEY, type SquadPlayer, type TeamView } from './myTeamHelpers';
import {
  canPlacePlayer,
  findAssignment,
  placePlayer,
  positionSuitsSlot,
  removeFromSpot,
} from './myTeamLineup';
import { ActionButton, FindPlayerLink, TradeLink } from './MyTeamTableParts';
import type { MyTeamLineupState } from './useMyTeamLineup';

/** Field and table interactions: move, swap, drop and the per-row action cells. */
export function useMyTeamFieldActions(lineup: MyTeamLineupState) {
  const {
    data,
    assignments,
    baseline,
    dirty,
    selection,
    setSelection,
    setTeamView,
    setFocusedPlayerId,
    spots,
    editable: roundIsOpen,
    isSaving,
    statColumns,
    positionOf,
    isPlayerLocked,
    selectionName,
    noFitSlots,
    leagueId,
    viewedTeam,
    update,
    handleDrop,
  } = lineup;
  const editable = roundIsOpen && !isSaving;

  const tradeFor = (player: SquadPlayer | undefined) =>
    viewedTeam && player && !player.departed ? (
      <TradeLink leagueId={leagueId} ownerMemberId={viewedTeam.memberId} player={player} />
    ) : null;

  // Every state of the cell keeps its main button under one key. Move turns into Cancel in place,
  // and Swap into Move, so the keyboard stays on the button that was pressed.
  const cell = (main: React.JSX.Element, before: React.ReactNode = null) => (
    <span className="flex gap-2 max-sm:gap-1">
      {before}
      {main}
    </span>
  );

  /** The action cell for a lineup spot, following the ESPN/Yahoo Move → Move here/Swap pattern. */
  function spotAction(spot: LineupFieldSpot, occupant: SquadPlayer | undefined, locked: boolean) {
    if (viewedTeam) return tradeFor(occupant);
    if (!editable) return null;
    if (locked) {
      return <span className="text-xs font-semibold text-muted-foreground">Locked</span>;
    }
    if (!selection) {
      return cell(
        <ActionButton
          key="main"
          label={occupant ? 'Move' : 'Add'}
          ariaLabel={
            occupant ? `Move ${occupant.name} from ${spot.label}` : `Add a player to ${spot.label}`
          }
          onClick={() => tapSpot(spot)}
        />
      );
    }
    if (selection.kind === 'spot' && selection.spot.id === spot.id) {
      return cell(
        <ActionButton
          key="main"
          label="Cancel"
          ariaLabel="Cancel"
          onClick={() => setSelection(null)}
        />,
        selection.playerId ? (
          <ActionButton
            label="Bench"
            ariaLabel={`Move ${selectionName ?? 'player'} to the bench`}
            onClick={(event) => {
              update(removeFromSpot(assignments, spot));
              // This button goes with the player; the one beside it stays.
              (event.currentTarget.nextElementSibling as HTMLElement | null)?.focus();
            }}
          />
        ) : noFitSlots.includes(spot.slot) ? (
          <FindPlayerLink leagueId={leagueId} slot={spot.slot} />
        ) : null
      );
    }
    const movingPlayerId =
      selection.kind === 'bench' ? selection.playerId : (selection.playerId ?? null);
    if (!movingPlayerId) return null;
    if (!canPlacePlayer(assignments, movingPlayerId, spot, positionOf)) return null;
    return cell(
      <ActionButton
        key="main"
        tone="target"
        label={occupant ? 'Swap' : 'Move here'}
        ariaLabel={
          occupant
            ? `Swap ${selectionName ?? 'player'} with ${occupant.name}`
            : `Move here: ${selectionName ?? 'player'} to ${spot.label}`
        }
        onClick={() => update(placePlayer(assignments, movingPlayerId, spot))}
      />
    );
  }

  function benchAction(player: SquadPlayer, locked: boolean) {
    if (viewedTeam) return tradeFor(player);
    if (!editable) return null;
    if (locked) {
      return <span className="text-xs font-semibold text-muted-foreground">Locked</span>;
    }
    if (!selection) {
      return cell(
        <ActionButton
          key="main"
          label="Add"
          ariaLabel={`Add ${player.name} to the lineup`}
          onClick={() => tapBench(player)}
        />
      );
    }
    if (selection.kind === 'bench') {
      return selection.playerId === player.playerId
        ? cell(
            <ActionButton
              key="main"
              label="Cancel"
              ariaLabel="Cancel"
              onClick={() => setSelection(null)}
            />
          )
        : null;
    }
    if (!positionSuitsSlot(player.position, selection.spot.slot)) return null;
    return cell(
      <ActionButton
        key="main"
        tone="target"
        label={selection.playerId ? 'Swap' : 'Add'}
        ariaLabel={
          selection.playerId
            ? `Swap ${selectionName ?? 'player'} with ${player.name}`
            : `Add ${player.name} to ${selection.spot.label}`
        }
        onClick={() => tapBench(player)}
      />
    );
  }

  /** Drops a bench player from the squad, or says why that has to wait. */
  function dropAction(player: SquadPlayer, locked: boolean) {
    if (selection || !editable || locked) return null;
    if (player.dropLockedReason) {
      return (
        <span
          title={player.dropLockedReason}
          className="w-[4.5rem] whitespace-normal px-2 text-xs leading-tight text-muted-foreground"
        >
          <span aria-hidden="true">Can’t drop yet</span>
          <span className="sr-only">{player.dropLockedReason}</span>
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => void handleDrop(player)}
        aria-label={`Drop ${player.name}`}
        className={`inline-flex min-h-11 items-center rounded-cut px-2 text-xs font-semibold text-destructive-text hover:bg-muted ${focusOutline}`}
      >
        Drop
      </button>
    );
  }

  function showTeamView(view: TeamView) {
    setTeamView(view);
    try {
      window.localStorage.setItem(TEAM_VIEW_KEY, view);
    } catch {
      // Storage unavailable: the choice lasts for this visit only.
    }
  }

  const movingHint = !selection
    ? null
    : selection.kind === 'bench'
      ? `Placing ${selectionName ?? 'player'}: choose Here or Swap.`
      : selection.playerId
        ? `Moving ${selectionName ?? 'player'}: choose Here, Swap or Bench. Only spots they can play are offered.`
        : `Filling ${selection.spot.label}: choose a bench player who can play ${selection.spot.slot}.`;

  // Field view: the same moves as the list's Move → Move here/Swap buttons, driven by taps.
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
    const occupant = findAssignment(assignments, spot);
    if (!editable) {
      if (occupant) setFocusedPlayerId(occupant.playerId);
      return;
    }
    if (selection?.kind === 'spot' && selection.spot.id === spot.id) {
      setSelection(null);
      return;
    }
    if (movingPlayerId && spotTargetFor(spot)) {
      update(placePlayer(assignments, movingPlayerId, spot));
      setFocusedPlayerId(movingPlayerId);
      return;
    }
    if (occupant && isPlayerLocked(occupant.playerId)) {
      if (!selection) setFocusedPlayerId(occupant.playerId);
      return;
    }
    setFocusedPlayerId(occupant?.playerId ?? null);
    setSelection({ kind: 'spot', spot, playerId: occupant?.playerId ?? null });
  }

  function benchTargetFor(player: SquadPlayer): FieldTarget {
    if (!editable || selection?.kind !== 'spot' || isPlayerLocked(player.playerId)) return null;
    if (!positionSuitsSlot(player.position, selection.spot.slot)) return null;
    return selection.playerId ? 'swap' : 'here';
  }

  function tapBench(player: SquadPlayer) {
    if (!editable) {
      setFocusedPlayerId(player.playerId);
      return;
    }
    if (selection?.kind === 'bench' && selection.playerId === player.playerId) {
      setSelection(null);
      return;
    }
    if (selection?.kind === 'spot' && benchTargetFor(player)) {
      update(placePlayer(assignments, player.playerId, selection.spot));
      setFocusedPlayerId(player.playerId);
      return;
    }
    if (isPlayerLocked(player.playerId)) {
      if (!selection) setFocusedPlayerId(player.playerId);
      return;
    }
    setFocusedPlayerId(player.playerId);
    setSelection({ kind: 'bench', playerId: player.playerId });
  }

  /** A click anywhere on a table row acts like tapping that player on the field. */
  function handleRowClick(event: React.MouseEvent<HTMLElement>, action: () => void) {
    if ((event.target as HTMLElement).closest('button, a, input, select, label')) return;
    action();
  }

  const autosubTagByPlayerId = new Map<
    string,
    { tone: 'warn' | 'bad'; label: string; title: string }
  >();
  for (const sub of data?.autosubs ?? []) {
    autosubTagByPlayerId.set(sub.replacementPlayerId, {
      tone: 'warn',
      label: sub.outgoingPlayerName ? `Autosub for ${sub.outgoingPlayerName}` : 'Autosub',
      title: `Stepped in from INT ${sub.interchangeSlotIndex + 1} for ${sub.outgoingPlayerName ?? 'starter'}`,
    });
    autosubTagByPlayerId.set(sub.outgoingPlayerId, {
      tone: 'bad',
      label: sub.replacementPlayerName ? `Subbed → ${sub.replacementPlayerName}` : 'Subbed off',
      title: `Replaced by ${sub.replacementPlayerName ?? 'interchange'} (INT ${sub.interchangeSlotIndex + 1})`,
    });
  }

  const fieldGroups = groupSpots(spots);
  // Minimum table widths; narrower screens scroll the stats while slot and player stay pinned.
  // Phones: slot 4.5rem, player 8.5rem, action 9rem. From sm: player 10.5rem and action 10.25rem,
  // which fits Bench and Cancel side by side, so neither slides under the pinned player column
  // (Apple, Lockups: room to grow). The stat columns have no width, so they share what is left and
  // never drop under 3.375rem; the last is a little wider for the card's edge. The 5.25rem opponent
  // column and a wider player column come in only where there is room to spare.
  const tableMinWidthStyle = {
    '--table-min': `${4.5 + 8.5 + 9 + 0.625 + statColumns.length * 3.375}rem`,
    '--table-min-sm': `${4.5 + 10.5 + 10.25 + 0.625 + statColumns.length * 3.375}rem`,
    '--table-min-xl': `${4.5 + 16 + 10.25 + 5.25 + 0.625 + statColumns.length * 3.375}rem`,
  } as CSSProperties;
  const statsById = data?.playerStats?.playersById ?? {};
  const onFieldTotals = sumOnFieldAverages(statColumns, assignments, statsById);
  const baselineTotals = dirty ? sumOnFieldAverages(statColumns, baseline, statsById) : null;
  const onFieldDeltas = baselineTotals
    ? onFieldTotals.map((total, index) => {
        const previous = baselineTotals[index];
        if (total === null || previous === null) return null;
        const diff = Math.round((total - previous) * 10) / 10;
        return Math.abs(diff) < 0.05 ? null : diff;
      })
    : null;

  return {
    movingPlayerId,
    fieldGroups,
    tableMinWidthStyle,
    statsById,
    onFieldTotals,
    onFieldDeltas,
    spotAction,
    benchAction,
    dropAction,
    autosubTagByPlayerId,
    showTeamView,
    movingHint,
    spotTargetFor,
    tapSpot,
    benchTargetFor,
    tapBench,
    handleRowClick,
  };
}
