'use client';

import type { CSSProperties } from 'react';
import { sumOnFieldAverages } from '@/lib/leagues/lineupTotals';
import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import type { FieldTarget } from './LineupField';
import { FIELD_COLLAPSED_KEY, groupSpots, revealRow, type SquadPlayer } from './myTeamHelpers';
import {
  canPlacePlayer,
  findAssignment,
  placePlayer,
  positionSuitsSlot,
  removeFromSpot,
} from './myTeamLineup';
import { ActionButton, FindPlayerLink } from './MyTeamTableParts';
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
    setFieldCollapsed,
    spots,
    editable: roundIsOpen,
    isSaving,
    statColumns,
    positionOf,
    isPlayerLocked,
    selectionName,
    noFitSlots,
    leagueId,
    update,
  } = lineup;
  const editable = roundIsOpen && !isSaving;

  /** The action cell for a lineup spot, following the ESPN/Yahoo Move → Move here/Swap pattern. */
  function spotAction(spot: LineupFieldSpot, occupant: SquadPlayer | undefined, locked: boolean) {
    if (!editable) return null;
    if (locked) {
      return <span className="text-xs font-semibold text-muted-foreground">Locked</span>;
    }
    // Every state of the cell keeps its main button under one key. Move turns into Cancel in place,
    // and Swap into Move, so the keyboard stays on the button that was pressed.
    const cell = (main: React.JSX.Element, before: React.ReactNode = null) => (
      <span className="flex gap-2 max-sm:gap-1">
        {before}
        {main}
      </span>
    );
    if (!selection) {
      return cell(
        <ActionButton
          key="main"
          label={occupant ? 'Move' : 'Add'}
          ariaLabel={
            occupant ? `Move ${occupant.name} from ${spot.label}` : `Add a player to ${spot.label}`
          }
          onClick={() => setSelection({ kind: 'spot', spot, playerId: occupant?.playerId ?? null })}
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
        label={selection.playerId ? 'Swap' : 'Add'}
        ariaLabel={
          selection.playerId
            ? `Swap ${selectionName ?? 'player'} with ${player.name}`
            : `Add ${player.name} to ${selection.spot.label}`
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
  // Minimum table widths; narrower screens scroll the stats while slot and player stay pinned.
  // Phones: slot 4.5rem, player 8.5rem, action 9rem. From sm: player 11rem, action 11rem and the
  // 8rem opponent column. Every stat column is 4.25rem. The action column fits Bench and Cancel
  // side by side, so neither slides under the pinned player column (Apple, Lockups: room to grow).
  const tableMinWidthStyle = {
    '--table-min': `${4.5 + 8.5 + 9 + statColumns.length * 4.25}rem`,
    '--table-min-sm': `${4.5 + 11 + 11 + 8 + statColumns.length * 4.25}rem`,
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
    toggleField,
    spotTargetFor,
    tapSpot,
    benchTargetFor,
    tapBench,
    handleRowClick,
  };
}
