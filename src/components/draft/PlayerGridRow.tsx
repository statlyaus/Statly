'use client';

import React from 'react';
import Image from 'next/image';
import { CheckCircle2, ListPlus, Star, X } from 'lucide-react';

import { buttonStyles, focusOutlineInset, tableStyles } from '@/components/ui/controlStyles';
import { getStatlyZPresentation } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import { getTeamAbbreviation, getTeamLogo } from '@/lib/teamLogos';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { DraftPlayer } from '@/types/draft';

// Row actions sit in a dense row (small recipe) but keep a 44px tap target and fit three across.
const ROW_ACTION_LAYOUT_CLASS = 'min-h-11 w-full gap-1 px-1.5 text-xs';
const ROW_ACTION_OUTLINE_CLASS = cn(buttonStyles({ size: 'sm' }), ROW_ACTION_LAYOUT_CLASS);

function formatLeagueStat(player: DraftPlayer, category: FantasyCategoryKey): string {
  const categoryData = FANTASY_CATEGORIES[category];
  const value = player.stats?.[category];

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }

  if (categoryData.format === 'percentage') {
    return `${value.toFixed(1)}%`;
  }

  return value.toFixed(categoryData.format === 'decimal' ? 2 : 1);
}

// An armed pick turns sun, the brand's "picked" colour, so Confirm reads apart from Select.
function getSelectActionClass(isArmed: boolean): string {
  return cn(
    buttonStyles({ variant: 'primary', size: 'sm' }),
    ROW_ACTION_LAYOUT_CLASS,
    isArmed && 'bg-warning text-warning-foreground hover:bg-warning/90'
  );
}

/** Row clicks and Enter only choose a player; drafting needs the explicit Confirm pick button. */
export interface PickControls {
  armedPlayerId: string | null;
  onArm: (player: DraftPlayer) => void;
  onConfirm: (player: DraftPlayer) => void;
  onCancel: () => void;
}

interface PlayerIdentityCellProps {
  player: DraftPlayer;
  teamLogo: string;
  teamAbbreviation: string;
  isQueued: boolean;
  isWatched: boolean;
}

function PlayerIdentityCell({
  player,
  teamLogo,
  teamAbbreviation,
  isQueued,
  isWatched,
}: PlayerIdentityCellProps): React.JSX.Element {
  const showInjury = player.injuryStatus && player.injuryStatus !== 'healthy';

  return (
    <th
      scope="row"
      className={cn(
        tableStyles.td,
        'sticky left-0 z-[1] bg-card font-normal transition-colors group-hover:bg-muted sm:px-5'
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="hidden h-11 w-11 flex-shrink-0 items-center justify-center border border-border bg-muted p-1.5 sm:flex">
          <Image
            src={teamLogo}
            alt=""
            aria-hidden="true"
            width={32}
            height={32}
            unoptimized={teamLogo.endsWith('.svg')}
            className="h-8 max-w-8 object-contain"
            style={{ width: 'auto' }}
          />
        </span>
        <div className="min-w-0">
          <div className="truncate text-base font-semibold text-foreground">{player.name}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="border border-border bg-field px-2 py-0.5 font-semibold text-foreground">
              {player.position}
            </span>
            <span className="border border-border bg-field px-2 py-0.5 font-medium text-foreground">
              {teamAbbreviation}
            </span>
            <span>{player.club}</span>
            {player.adp && <span className="bg-muted px-2 py-0.5">ADP {player.adp}</span>}
            {isQueued && (
              <span className="border border-primary/30 bg-primary/15 px-2 py-0.5 font-medium text-primary">
                Queued
              </span>
            )}
            {isWatched && (
              <span className="border border-border bg-accent px-2 py-0.5 font-medium text-accent-foreground">
                Watchlist
              </span>
            )}
            {showInjury && (
              <span className="border border-warning/40 bg-warning/15 px-2 py-0.5 font-medium text-warning-foreground">
                {getInjuryLabel(player.injuryStatus)}
              </span>
            )}
          </div>
        </div>
      </div>
    </th>
  );
}

function getInjuryLabel(status: DraftPlayer['injuryStatus']): string {
  if (status === 'out') return 'Out';
  if (status === 'injured') return 'Injured';
  return 'Questionable';
}

function PlayerStatlyZCell({ player }: { player: DraftPlayer }): React.JSX.Element {
  const statlyZ = getStatlyZPresentation(player);

  return (
    <td className={cn(tableStyles.td, tableStyles.number, 'border-l border-border/60')}>
      <div className="inline-flex min-w-16 flex-col items-end justify-center gap-1">
        <span
          className="text-lg font-semibold leading-none text-foreground tabular-nums"
          aria-label={statlyZ.accessibleLabel}
        >
          {statlyZ.value}
        </span>
        {statlyZ.state === 'partial' && (
          <span className="border border-border bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium uppercase text-muted-foreground">
            Partial
          </span>
        )}
      </div>
    </td>
  );
}

interface PlayerStatCellsProps {
  player: DraftPlayer;
  visibleCategories: FantasyCategoryKey[];
}

function PlayerStatCells({ player, visibleCategories }: PlayerStatCellsProps): React.JSX.Element {
  if (visibleCategories.length === 0) {
    return (
      <td className={cn(tableStyles.td, 'border-l border-border/60 text-muted-foreground')}>
        League categories pending.
      </td>
    );
  }

  return (
    <>
      {visibleCategories.map((category) => {
        const categoryData = FANTASY_CATEGORIES[category];
        const displayValue = formatLeagueStat(player, category);

        return (
          <td
            key={category}
            className={cn(
              tableStyles.td,
              tableStyles.number,
              'border-l border-border/60 px-3 font-semibold text-foreground'
            )}
            aria-label={`${categoryData.label}: ${displayValue}`}
          >
            <span className="inline-flex min-w-12 justify-end tabular-nums">{displayValue}</span>
          </td>
        );
      })}
    </>
  );
}

interface PlayerRowActionsProps {
  player: DraftPlayer;
  isWatched: boolean;
  isQueued: boolean;
  isLoading: boolean;
  isQueueMutationPending: boolean;
  isWatchlistPending: boolean;
  selectionInFlight: boolean;
  canMakePick: boolean;
  pendingSelectionId: string | null;
  onToggleWatchlist: (player: DraftPlayer) => void;
  onAddToQueue: (player: DraftPlayer) => void;
  pickControls: PickControls;
}

function PlayerRowActions({
  player,
  isWatched,
  isQueued,
  isLoading,
  isQueueMutationPending,
  isWatchlistPending,
  selectionInFlight,
  canMakePick,
  pendingSelectionId,
  onToggleWatchlist,
  onAddToQueue,
  pickControls,
}: PlayerRowActionsProps): React.JSX.Element {
  const isArmed = pickControls.armedPlayerId === player.id;
  const actionDisabled = isLoading || selectionInFlight;
  const watchlistDisabled = isWatchlistPending;
  const queueDisabled = isQueueMutationPending || isQueued;
  const selectDisabled = !canMakePick || actionDisabled;

  return (
    <td
      className={cn(
        tableStyles.td,
        'sticky right-0 z-[1] bg-card border-l border-border/60 px-3 transition-colors group-hover:bg-muted'
      )}
    >
      <div className="grid grid-cols-[44px_44px_1fr] items-center gap-2 sm:grid-cols-3">
        {isArmed ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              pickControls.onCancel();
            }}
            className={ROW_ACTION_OUTLINE_CLASS}
            aria-label={`Cancel pick: ${player.name}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Cancel</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleWatchlist(player);
            }}
            disabled={watchlistDisabled}
            className={ROW_ACTION_OUTLINE_CLASS}
            aria-label={`${isWatched ? 'Remove' : 'Add'} ${player.name} ${isWatched ? 'from' : 'to'} watchlist`}
          >
            <Star
              className="h-4 w-4"
              aria-hidden="true"
              fill={isWatched ? 'currentColor' : 'none'}
            />
            <span className="sr-only sm:not-sr-only">{isWatched ? 'Watched' : 'Watch'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onAddToQueue(player);
          }}
          disabled={queueDisabled}
          className={ROW_ACTION_OUTLINE_CLASS}
          aria-label={isQueued ? `${player.name} already in queue` : `Add ${player.name} to queue`}
        >
          <ListPlus className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{isQueued ? 'Queued' : 'Queue'}</span>
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            if (isArmed) {
              pickControls.onConfirm(player);
            } else {
              pickControls.onArm(player);
            }
          }}
          disabled={selectDisabled}
          className={getSelectActionClass(isArmed)}
          aria-label={isArmed ? `Confirm pick: ${player.name}` : `Select ${player.name}`}
        >
          <CheckCircle2 className="hidden h-4 w-4 sm:block" aria-hidden="true" />
          <span>
            {isLoading || pendingSelectionId === player.id
              ? 'Selecting'
              : isArmed
                ? 'Confirm'
                : 'Select'}
          </span>
        </button>
      </div>
    </td>
  );
}

interface PlayerTableRowProps {
  player: DraftPlayer;
  index: number;
  isFocused: boolean;
  isTabStop?: boolean;
  isSelected: boolean;
  isQueued: boolean;
  isWatched: boolean;
  isLoading: boolean;
  isQueueMutationPending: boolean;
  isWatchlistPending: boolean;
  selectionInFlight: boolean;
  canMakePick: boolean;
  pendingSelectionId: string | null;
  visibleCategories: FantasyCategoryKey[];
  onKeyDown: (event: React.KeyboardEvent, playerIndex: number) => void;
  onFocusChange: (index: number | null) => void;
  pickControls: PickControls;
  onAddToQueue: (player: DraftPlayer) => void;
  onToggleWatchlist: (player: DraftPlayer) => void;
  registerRow: (index: number, element: HTMLTableRowElement | null) => void;
}

export function PlayerTableRow({
  player,
  index,
  isFocused,
  isTabStop,
  isSelected,
  isQueued,
  isWatched,
  isLoading,
  isQueueMutationPending,
  isWatchlistPending,
  selectionInFlight,
  canMakePick,
  pendingSelectionId,
  visibleCategories,
  onKeyDown,
  onFocusChange,
  pickControls,
  onAddToQueue,
  onToggleWatchlist,
  registerRow,
}: PlayerTableRowProps): React.JSX.Element {
  const teamLogo = getTeamLogo(player.club);
  const teamAbbreviation = getTeamAbbreviation(player.club);
  const rowClassName = cn(
    tableStyles.linkRow,
    `group cursor-pointer bg-card [content-visibility:auto] hover:bg-muted ${focusOutlineInset}`,
    isFocused && 'bg-muted outline-[3px] outline-dashed outline-ring -outline-offset-[3px]',
    isSelected && 'bg-primary/15'
  );

  return (
    <tr
      key={player.id}
      ref={(element) => registerRow(index, element)}
      className={rowClassName}
      tabIndex={(isTabStop ?? (isFocused || index === 0)) ? 0 : -1}
      onKeyDown={(event) => onKeyDown(event, index)}
      onFocus={() => onFocusChange(index)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onFocusChange(null);
        }
      }}
      onClick={() => pickControls.onArm(player)}
      aria-label={`${player.name}, ${player.position}, ${player.club}. Press Enter to choose, then confirm the pick.`}
      aria-rowindex={index + (visibleCategories.length > 0 ? 3 : 2)}
      data-selected={isSelected ? 'true' : undefined}
      data-player-row="true"
    >
      <PlayerIdentityCell
        player={player}
        teamLogo={teamLogo}
        teamAbbreviation={teamAbbreviation}
        isQueued={isQueued}
        isWatched={isWatched}
      />
      <PlayerStatlyZCell player={player} />
      <PlayerStatCells player={player} visibleCategories={visibleCategories} />
      <PlayerRowActions
        player={player}
        isWatched={isWatched}
        isQueued={isQueued}
        isLoading={isLoading}
        isQueueMutationPending={isQueueMutationPending}
        isWatchlistPending={isWatchlistPending}
        selectionInFlight={selectionInFlight}
        canMakePick={canMakePick}
        pendingSelectionId={pendingSelectionId}
        onToggleWatchlist={onToggleWatchlist}
        onAddToQueue={onAddToQueue}
        pickControls={pickControls}
      />
    </tr>
  );
}
