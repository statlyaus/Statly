'use client';

import React from 'react';
import { BarChart3, CheckCircle2, ListPlus, Star, X } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  badgeStyles,
  buttonStyles,
  chipStyles,
  noTilt,
  tableStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { describeClubChange, describePositionChange } from '@/lib/players/positionChange';
import { formatByeRoundsBadge, formatInjurySummary } from '@/lib/players/positionalVorp';
import { getWatchlistTagMeta, parseWatchlistNote } from '@/lib/players/watchlistNotes';
import { getStatlyZPresentation } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { DraftPlayer } from '@/types/draft';

import {
  resolveTransferSourceClub,
  type ProjectedResearchPlayer,
  type StatDisplayBasis,
} from './playerResearchModel';

export type PlayerGridMode = 'draft' | 'research';

// Row actions sit in a dense row (small recipe) but keep a 44px tap target and fit three across.
const ROW_ACTION_LAYOUT_CLASS = 'min-h-11 w-full gap-1 px-1.5 text-xs';
const ROW_ACTION_OUTLINE_CLASS = cn(buttonStyles({ size: 'sm' }), ROW_ACTION_LAYOUT_CLASS);

function formatLeagueStat(
  player: DraftPlayer,
  category: FantasyCategoryKey,
  statBasis: StatDisplayBasis
): string {
  const categoryData = FANTASY_CATEGORIES[category];
  const source = statBasis === 'totals' ? (player.seasonTotals ?? player.stats) : player.stats;
  const value = source?.[category];

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }

  if (categoryData.format === 'percentage') {
    return `${value.toFixed(1)}%`;
  }

  if (statBasis === 'totals') {
    return Number.isInteger(value)
      ? value.toLocaleString('en-AU')
      : value.toLocaleString('en-AU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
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
  /** Whether your team has an open spot for the player. The server refuses a pick that has none. */
  hasSpot: (player: DraftPlayer) => boolean;
  onArm: (player: DraftPlayer) => void;
  onConfirm: (player: DraftPlayer) => void;
  onCancel: () => void;
}

interface PlayerIdentityCellProps {
  player: ProjectedResearchPlayer;
  isQueued: boolean;
  isWatched: boolean;
  watchlistNote?: string;
  isCompared?: boolean;
  isCompareFull?: boolean;
  onInspectPlayer?: (player: ProjectedResearchPlayer) => void;
  onToggleCompare?: (playerId: string) => void;
}

function PlayerIdentityCell({
  player,
  isQueued,
  isWatched,
  watchlistNote,
  isCompared = false,
  isCompareFull = false,
  onInspectPlayer,
  onToggleCompare,
}: PlayerIdentityCellProps): React.JSX.Element {
  const injurySummary = formatInjurySummary(player);
  const byeBadge = formatByeRoundsBadge(player.byeRounds);
  const positionChange = describePositionChange(player.position, player.previousPosition);
  const clubChange = describeClubChange(player.club, resolveTransferSourceClub(player));
  const parsedNote = parseWatchlistNote(watchlistNote);
  const tagMeta = parsedNote.tag ? getWatchlistTagMeta(parsedNote.tag) : null;
  const adpDelta =
    typeof player.adpValueDelta === 'number' && Math.abs(player.adpValueDelta) >= 4
      ? player.adpValueDelta
      : null;

  return (
    <th
      scope="row"
      className={cn(
        tableStyles.td,
        'sticky left-0 z-[1] bg-card font-normal shadow-[1px_0_0_0_var(--border)] transition-colors group-hover:bg-muted sm:px-5'
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0">
          {onInspectPlayer ? (
            <button
              type="button"
              data-row-slot="inspect"
              onClick={(event) => {
                event.stopPropagation();
                onInspectPlayer(player);
              }}
              aria-label={`${player.name}, view multi-year stats`}
              className={cn(
                textLinkStyles,
                'inline-flex min-h-6 max-sm:min-h-11 cursor-pointer items-center break-words text-left text-base leading-snug'
              )}
            >
              {player.name}
            </button>
          ) : (
            <div className="break-words text-base font-semibold leading-snug text-foreground">
              {player.name}
            </div>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="border border-border bg-field px-2 py-0.5 font-semibold text-foreground">
              {player.position}
            </span>
            <ClubSquare club={player.club} />
            {positionChange.hasChanged && positionChange.badgeLabel ? (
              <span className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}>
                {positionChange.badgeLabel}
              </span>
            ) : null}
            {clubChange ? (
              <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                {clubChange.badgeLabel}
              </span>
            ) : null}
            {byeBadge ? (
              <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                {byeBadge}
              </span>
            ) : null}
            {typeof player.adp === 'number' ? (
              <span
                className="bg-muted px-2 py-0.5 tabular-nums"
                title={
                  adpDelta !== null
                    ? `${Math.abs(adpDelta).toFixed(1)} picks ${adpDelta > 0 ? 'of value against' : 'ahead of'} average draft position`
                    : 'Average draft position'
                }
              >
                ADP {player.adp}
                {adpDelta !== null
                  ? ` (${adpDelta > 0 ? `+${adpDelta.toFixed(1)}` : adpDelta.toFixed(1)})`
                  : ''}
              </span>
            ) : null}
            {typeof player.rosteredPct === 'number' ? (
              <span className="bg-muted px-2 py-0.5 tabular-nums">{player.rosteredPct}% owned</span>
            ) : null}
            {isQueued && (
              <span className="border border-primary/30 bg-primary/15 px-2 py-0.5 font-medium text-primary">
                Queued
              </span>
            )}
            {isWatched && !tagMeta && (
              <span className="border border-border bg-accent px-2 py-0.5 font-medium text-accent-foreground">
                Watchlist
              </span>
            )}
            {tagMeta ? (
              <span className={badgeStyles({ tone: tagMeta.badgeTone, size: 'xs', caps: false })}>
                {tagMeta.label}
              </span>
            ) : null}
            {parsedNote.text ? (
              <span
                title={parsedNote.text}
                className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}
              >
                Note
              </span>
            ) : null}
            {injurySummary && (
              <span className="border border-warning/40 bg-warning/15 px-2 py-0.5 font-medium text-warning-foreground">
                {injurySummary}
              </span>
            )}
            {onToggleCompare ? (
              <button
                type="button"
                data-row-slot="pin"
                aria-pressed={isCompared}
                disabled={!isCompared && isCompareFull}
                aria-label={`Pin ${player.name} to comparison`}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleCompare(player.id);
                }}
                className={cn(
                  chipStyles({ picked: isCompared }),
                  'min-h-7 max-sm:min-h-11 px-2 py-0.5 text-xs disabled:cursor-not-allowed disabled:border-dashed disabled:border-muted-foreground disabled:bg-transparent disabled:text-muted-foreground disabled:hover:bg-transparent'
                )}
              >
                Pin
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </th>
  );
}

function formatSignedScore(value: number): string {
  const normalized = Object.is(Math.round(value * 100) / 100, -0) ? 0 : value;
  const formatted = normalized.toFixed(2);
  return normalized > 0.005 ? `+${formatted}` : formatted;
}

function formatYoyDelta(delta: number): string {
  const formatted = Math.abs(delta) < 0.005 ? '0.00' : delta.toFixed(2);
  return delta > 0.005 ? `+${formatted}` : formatted;
}

function PlayerStatlyZCell({ player }: { player: ProjectedResearchPlayer }): React.JSX.Element {
  const statlyZ = getStatlyZPresentation(player);
  const yoy = typeof player.yoyZDelta === 'number' ? player.yoyZDelta : null;
  const vorp =
    (player.gamesPlayed ?? 0) > 0 && typeof player.vorpScore === 'number' ? player.vorpScore : null;

  return (
    <td className={cn(tableStyles.td, tableStyles.number, 'border-l border-border/60')}>
      <div className="inline-flex min-w-16 flex-col items-end justify-center gap-1">
        <span
          className="text-lg font-semibold leading-none text-foreground tabular-nums"
          aria-label={statlyZ.accessibleLabel}
        >
          {statlyZ.value}
        </span>
        {vorp !== null ? (
          <span className="text-[0.6875rem] font-semibold tabular-nums text-muted-foreground">
            VORP {formatSignedScore(vorp)}
          </span>
        ) : null}
        {yoy !== null ? (
          <span
            className={cn(
              'text-[0.6875rem] font-semibold tabular-nums',
              yoy >= 0.3
                ? 'text-success'
                : yoy <= -0.3
                  ? 'text-warning-text'
                  : 'text-muted-foreground'
            )}
          >
            {formatYoyDelta(yoy)} YoY
          </span>
        ) : null}
        {statlyZ.state === 'partial' && (
          <span className="border border-border bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium uppercase text-muted-foreground">
            Partial
          </span>
        )}
      </div>
    </td>
  );
}

function PlayerGamesCell({ player }: { player: DraftPlayer }): React.JSX.Element {
  const games =
    typeof player.gamesPlayed === 'number' && Number.isFinite(player.gamesPlayed)
      ? String(player.gamesPlayed)
      : '—';
  const togPct =
    typeof player.timeOnGroundPct === 'number' &&
    Number.isFinite(player.timeOnGroundPct) &&
    player.timeOnGroundPct > 0
      ? `${Math.round(player.timeOnGroundPct)}% TOG`
      : null;

  return (
    <td
      className={cn(
        tableStyles.td,
        tableStyles.number,
        'border-l border-border/60 px-3 text-muted-foreground'
      )}
      aria-label={`Games played: ${games}${togPct ? `, ${togPct}` : ''}`}
    >
      <div className="inline-flex min-w-10 flex-col items-end justify-center gap-0.5 tabular-nums">
        <span>{games}</span>
        {togPct ? <span className="text-[0.6875rem] font-medium">{togPct}</span> : null}
      </div>
    </td>
  );
}

interface PlayerStatCellsProps {
  player: DraftPlayer;
  visibleCategories: FantasyCategoryKey[];
  statBasis: StatDisplayBasis;
  puntedSet: ReadonlySet<FantasyCategoryKey>;
}

function PlayerStatCells({
  player,
  visibleCategories,
  statBasis,
  puntedSet,
}: PlayerStatCellsProps): React.JSX.Element {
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
        const displayValue = formatLeagueStat(player, category, statBasis);
        const isPunted = puntedSet.has(category);

        return (
          <td
            key={category}
            className={cn(
              tableStyles.td,
              tableStyles.number,
              'border-l border-border/60 px-3 font-semibold',
              isPunted ? 'text-muted-foreground line-through' : 'text-foreground'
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
  player: ProjectedResearchPlayer;
  mode: PlayerGridMode;
  canManageShortlist: boolean;
  canManageQueue: boolean;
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
  onInspectPlayer?: (player: ProjectedResearchPlayer) => void;
  pickControls: PickControls;
}

function PlayerRowActions({
  player,
  mode,
  canManageShortlist,
  canManageQueue,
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
  onInspectPlayer,
  pickControls,
}: PlayerRowActionsProps): React.JSX.Element {
  const isArmed = pickControls.armedPlayerId === player.id;
  const actionDisabled = isLoading || selectionInFlight;
  const watchlistDisabled = isWatchlistPending;
  const queueDisabled = isQueueMutationPending || isQueued;
  const hasSpot = pickControls.hasSpot(player);
  const selectDisabled = !canMakePick || actionDisabled || !hasSpot;

  if (mode === 'research' && !canManageShortlist) {
    return (
      <td
        className={cn(
          tableStyles.td,
          'sticky right-0 z-[1] bg-card px-3 shadow-[-1px_0_0_0_var(--border)] transition-colors group-hover:bg-muted'
        )}
      >
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onInspectPlayer?.(player);
          }}
          className={cn(buttonStyles({ size: 'sm' }), noTilt, ROW_ACTION_LAYOUT_CLASS)}
          data-row-slot="compare"
          aria-label={`Compare ${player.name} across seasons`}
        >
          <BarChart3 className="h-4 w-4" aria-hidden="true" />
          <span>Compare</span>
        </button>
      </td>
    );
  }

  if (mode === 'research' && !canManageQueue) {
    return (
      <td
        className={cn(
          tableStyles.td,
          'sticky right-0 z-[1] bg-card px-3 shadow-[-1px_0_0_0_var(--border)] transition-colors group-hover:bg-muted'
        )}
      >
        <div className="grid grid-cols-[44px_1fr] items-center gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleWatchlist(player);
            }}
            disabled={watchlistDisabled}
            className={ROW_ACTION_OUTLINE_CLASS}
            data-row-slot="watch"
            aria-pressed={isWatched}
            aria-label={`Watch ${player.name}`}
          >
            <Star
              className="h-4 w-4"
              aria-hidden="true"
              fill={isWatched ? 'currentColor' : 'none'}
            />
            <span className="sr-only sm:not-sr-only">Watch</span>
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onInspectPlayer?.(player);
            }}
            className={ROW_ACTION_OUTLINE_CLASS}
            data-row-slot="compare"
            aria-label={`Compare ${player.name} across seasons`}
          >
            <BarChart3 className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            <span>Compare</span>
          </button>
        </div>
      </td>
    );
  }

  return (
    <td
      className={cn(
        tableStyles.td,
        'sticky right-0 z-[1] bg-card px-3 shadow-[-1px_0_0_0_var(--border)] transition-colors group-hover:bg-muted'
      )}
    >
      <div className="grid grid-cols-[44px_44px_1fr] items-center gap-2 sm:grid-cols-3">
        {mode === 'draft' && isArmed ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              pickControls.onCancel();
            }}
            className={ROW_ACTION_OUTLINE_CLASS}
            data-row-slot="watch"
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
            data-row-slot="watch"
            aria-pressed={isWatched}
            aria-label={`Watch ${player.name}`}
          >
            <Star
              className="h-4 w-4"
              aria-hidden="true"
              fill={isWatched ? 'currentColor' : 'none'}
            />
            <span className="sr-only sm:not-sr-only">Watch</span>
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
          data-row-slot="queue"
          aria-pressed={isQueued}
          aria-label={`Queue ${player.name}`}
        >
          <ListPlus className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Queue</span>
        </button>
        {mode === 'research' ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onInspectPlayer?.(player);
            }}
            className={ROW_ACTION_OUTLINE_CLASS}
            data-row-slot="compare"
            aria-label={`Compare ${player.name} across seasons`}
          >
            <BarChart3 className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            <span>Compare</span>
          </button>
        ) : (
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
            data-row-slot="select"
            aria-label={
              !hasSpot
                ? `No spot for ${player.name}`
                : isArmed
                  ? `Confirm pick: ${player.name}`
                  : `Select ${player.name}`
            }
          >
            {hasSpot ? (
              <CheckCircle2 className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            ) : null}
            <span>
              {isLoading || pendingSelectionId === player.id
                ? 'Selecting'
                : !hasSpot
                  ? 'No spot'
                  : isArmed
                    ? 'Confirm pick'
                    : 'Select'}
            </span>
          </button>
        )}
      </div>
    </td>
  );
}

interface PlayerTableRowProps {
  player: ProjectedResearchPlayer;
  mode?: PlayerGridMode;
  canManageShortlist?: boolean;
  canManageQueue?: boolean;
  statBasis?: StatDisplayBasis;
  puntedSet?: ReadonlySet<FantasyCategoryKey>;
  index: number;
  isFocused: boolean;
  isSelected: boolean;
  isQueued: boolean;
  isWatched: boolean;
  watchlistNote?: string;
  isCompared?: boolean;
  isCompareFull?: boolean;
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
  onInspectPlayer?: (player: ProjectedResearchPlayer) => void;
  onToggleCompare?: (playerId: string) => void;
  registerRow: (index: number, element: HTMLTableRowElement | null) => void;
}

const EMPTY_PUNTED_SET = new Set<FantasyCategoryKey>();

/** Memoized: scrolling and room updates re-render the grid, not the rows whose props are the same. */
export const PlayerTableRow = React.memo(function PlayerTableRow({
  player,
  mode = 'draft',
  canManageShortlist = true,
  canManageQueue = canManageShortlist,
  statBasis = 'perGame',
  puntedSet = EMPTY_PUNTED_SET,
  index,
  isFocused,
  isSelected,
  isQueued,
  isWatched,
  watchlistNote,
  isCompared = false,
  isCompareFull = false,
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
  onInspectPlayer,
  onToggleCompare,
  registerRow,
}: PlayerTableRowProps): React.JSX.Element {
  const isAvoid = parseWatchlistNote(watchlistNote).tag === 'AVOID';
  const rowClassName = cn(
    tableStyles.linkRow,
    'group cursor-pointer bg-card [content-visibility:auto] hover:bg-muted',
    isAvoid && 'opacity-75',
    isFocused && 'bg-muted',
    isSelected && 'bg-primary/15'
  );

  // The row is not a control of its own (Apple, Lockups: one unit): its Watch, Queue and Select
  // buttons are the keyboard and screen reader targets. A click anywhere else on the row is a mouse
  // shortcut for Select (or opening the research drawer in research mode), and the arrow keys move
  // between rows from whichever button has focus.
  return (
    <tr
      key={player.id}
      ref={(element) => registerRow(index, element)}
      className={rowClassName}
      onKeyDown={(event) => onKeyDown(event, index)}
      onFocus={() => onFocusChange(index)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onFocusChange(null);
        }
      }}
      onClick={() => {
        if (mode === 'research' && onInspectPlayer) {
          onInspectPlayer(player);
        } else {
          pickControls.onArm(player);
        }
      }}
      aria-rowindex={index + (visibleCategories.length > 0 ? 3 : 2)}
      data-selected={isSelected ? 'true' : undefined}
      data-player-row="true"
    >
      <PlayerIdentityCell
        player={player}
        isQueued={isQueued}
        isWatched={isWatched}
        watchlistNote={watchlistNote}
        isCompared={isCompared}
        isCompareFull={isCompareFull}
        onInspectPlayer={onInspectPlayer}
        onToggleCompare={onToggleCompare}
      />
      <PlayerStatlyZCell player={player} />
      <PlayerGamesCell player={player} />
      <PlayerStatCells
        player={player}
        visibleCategories={visibleCategories}
        statBasis={statBasis}
        puntedSet={puntedSet}
      />
      <PlayerRowActions
        player={player}
        mode={mode}
        canManageShortlist={canManageShortlist}
        canManageQueue={canManageQueue}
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
        onInspectPlayer={onInspectPlayer}
        pickControls={pickControls}
      />
    </tr>
  );
});
