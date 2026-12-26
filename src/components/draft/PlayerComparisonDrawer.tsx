'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { Columns2, ListPlus, Star, X } from 'lucide-react';

import { PhoneComparisonTable, phonePlayerName } from '@/components/players/PhoneComparisonTable';
import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  badgeStyles,
  buttonStyles,
  chipStyles,
  floatingStyles,
  tableStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { useFocusTrap } from '@/hooks/useAccessibility';
import { useIsPhone } from '@/hooks/useIsPhone';
import type { PositionalVorpConfig } from '@/lib/players/positionalVorp';
import { cn } from '@/lib/utils';
import type { DraftPlayer } from '@/types/draft';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import {
  buildHeadToHeadComparison,
  MAX_COMPARISON_PLAYERS,
  type ComparisonPlayerSummary,
} from './playerComparisonModel';
import {
  formatSeasonChipSubtitle,
  projectPlayersForResearch,
  type ProjectedResearchPlayer,
  type StatDisplayBasis,
} from './playerResearchModel';
import type { CategoryDirections } from './sortDraftPlayers';

function formatSignedZ(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const normalized = Object.is(Math.round(value * 100) / 100, -0) ? 0 : value;
  const formatted = normalized.toFixed(2);
  return normalized > 0 ? `+${formatted}` : formatted;
}

export interface PlayerComparisonBarProps {
  players: readonly ProjectedResearchPlayer[];
  onOpenComparison: () => void;
  onRemovePlayer: (playerId: string) => void;
  onClearAll: () => void;
}

export function PlayerComparisonBar({
  players,
  onOpenComparison,
  onRemovePlayer,
  onClearAll,
}: PlayerComparisonBarProps): React.JSX.Element | null {
  const isPhone = useIsPhone();
  if (players.length === 0) return null;

  const names = players.map((player) => player.name);
  return (
    <>
      <section
        aria-label="Pinned players for comparison"
        // On a phone it stays on screen in two lines, the players then the buttons. The
        // draft room has no tab bar beneath it, so there the bar fills the safe area itself.
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 border-t-2 border-foreground bg-muted px-4 py-2.5',
          'max-md:fixed max-md:inset-x-0 max-md:bottom-[var(--bottom-edge)] max-md:z-30 max-md:py-2',
          '[html:has([data-draft-room-bar])_&]:max-md:bottom-0',
          '[html:has([data-draft-room-bar])_&]:max-md:pb-[calc(0.5rem+var(--bottom-edge))]'
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-md:contents">
          <span className="text-xs font-semibold text-foreground max-md:order-2">
            {isPhone
              ? `${players.length} of ${MAX_COMPARISON_PLAYERS} pinned`
              : `Compare (${players.length}/${MAX_COMPARISON_PLAYERS}):`}
          </span>
          <div className="contents max-md:order-1 max-md:flex max-md:w-full max-md:items-center max-md:gap-1.5">
            {players.map((player) => (
              <button
                key={player.id}
                type="button"
                onClick={() => onRemovePlayer(player.id)}
                aria-label={`${player.name}, remove from comparison`}
                className={cn(
                  buttonStyles({ variant: 'outline', size: 'sm' }),
                  'min-h-9 max-md:min-h-11 gap-1.5 px-2.5 text-xs',
                  players.length > 2 ? 'max-md:gap-0.5 max-md:px-1' : 'max-md:gap-1 max-md:px-2',
                  players.length > 1 && 'max-md:min-w-0 max-md:flex-1'
                )}
              >
                <span className="truncate">
                  {isPhone && players.length > 2
                    ? phonePlayerName(player.name, names)
                    : player.name}
                </span>
                <X className="size-3.5 shrink-0" aria-hidden="true" />
              </button>
            ))}
            {players.length < 2 ? (
              <span className="text-xs text-muted-foreground max-md:shrink-0">
                {isPhone
                  ? 'Pin one more to compare.'
                  : 'Pin at least one more player to compare head to head.'}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2 max-md:order-3">
          <button
            type="button"
            onClick={onClearAll}
            className={buttonStyles({
              variant: 'ghost',
              size: 'sm',
              className: 'max-md:min-h-11 max-md:px-2',
            })}
          >
            Clear
          </button>
          <button
            type="button"
            disabled={players.length < 2}
            onClick={onOpenComparison}
            className={buttonStyles({
              variant: 'outline',
              size: 'sm',
              className: 'max-md:min-h-11 max-md:px-2.5',
            })}
          >
            <Columns2 className="size-4 max-md:hidden" aria-hidden="true" />
            <span>
              Compare{players.length < 2 ? '' : ` ${players.length}`}
              <span className="max-[359px]:sr-only"> players</span>
            </span>
          </button>
        </div>
      </section>
      {/* The fixed bar's height, so the last player can be scrolled clear of it. */}
      <div
        aria-hidden="true"
        className="h-29 shrink-0 md:hidden [html:has([data-draft-room-bar])_&]:h-[calc(7.25rem+var(--bottom-edge))]"
      />
    </>
  );
}

export interface PlayerComparisonDrawerProps {
  isOpen: boolean;
  players: readonly DraftPlayer[];
  onClose: () => void;
  onRemovePlayer: (playerId: string) => void;
  onClearAll: () => void;
  onInspectPlayer?: (playerId: string) => void;
  visibleCategories: readonly FantasyCategoryKey[];
  categoryDirections?: CategoryDirections;
  puntedCategories?: readonly FantasyCategoryKey[];
  initialStatBasis?: StatDisplayBasis;
  activeSeason?: number | null;
  referenceYear?: number | null;
  vorpConfig?: PositionalVorpConfig;
  vorpBaselinePlayers?: readonly DraftPlayer[];
  watchedIds: ReadonlySet<string>;
  queuedIds: ReadonlySet<string>;
  pendingWatchlistIds?: ReadonlySet<string>;
  isQueueMutationPending?: boolean;
  canManageShortlist?: boolean;
  canManageQueue?: boolean;
  onToggleWatchlist?: (player: DraftPlayer) => void;
  onAddToQueue?: (player: DraftPlayer) => void;
}

export function PlayerComparisonDrawer({
  isOpen,
  players,
  onClose,
  onRemovePlayer,
  onClearAll,
  onInspectPlayer,
  visibleCategories,
  categoryDirections = {},
  puntedCategories = [],
  initialStatBasis = 'perGame',
  activeSeason,
  referenceYear,
  vorpConfig,
  vorpBaselinePlayers,
  watchedIds,
  queuedIds,
  pendingWatchlistIds = new Set(),
  isQueueMutationPending = false,
  canManageShortlist = true,
  canManageQueue = canManageShortlist,
  onToggleWatchlist,
  onAddToQueue,
}: PlayerComparisonDrawerProps): React.JSX.Element | null {
  const titleId = useId();
  const isPhone = useIsPhone();
  const dialogRef = useFocusTrap<HTMLDivElement>(isOpen && players.length > 0);
  const [statBasis, setStatBasis] = useState<StatDisplayBasis>(initialStatBasis);
  const [selectedSeason, setSelectedSeason] = useState<number | null>(activeSeason ?? null);

  useEffect(() => {
    setStatBasis(initialStatBasis);
  }, [initialStatBasis]);

  useEffect(() => {
    setSelectedSeason(activeSeason ?? null);
  }, [activeSeason]);

  useEffect(() => {
    if (!isOpen || players.length === 0) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen, players.length]);

  const seasonChoices = useMemo(() => {
    const fromRecent = new Set<number>();
    for (const player of players) {
      for (const entry of player.recentSeasons ?? []) {
        fromRecent.add(entry.season);
      }
      if (typeof player.statsSeason === 'number') {
        fromRecent.add(player.statsSeason);
      }
    }
    return Array.from(fromRecent).sort((a, b) => b - a);
  }, [players]);

  const effectiveSeason = selectedSeason ?? activeSeason ?? seasonChoices[0] ?? null;

  const projectedPlayers = useMemo(
    () =>
      projectPlayersForResearch(players, {
        statSeason: effectiveSeason,
        puntedCategories,
        vorpConfig,
        vorpBaselinePlayers,
      }),
    [effectiveSeason, players, puntedCategories, vorpBaselinePlayers, vorpConfig]
  );

  const comparison = useMemo(
    () =>
      buildHeadToHeadComparison({
        players: projectedPlayers,
        categories: visibleCategories,
        categoryDirections,
        puntedCategories,
        statBasis,
      }),
    [categoryDirections, projectedPlayers, puntedCategories, statBasis, visibleCategories]
  );

  if (!isOpen || players.length === 0) return null;

  const anchorYear = referenceYear ?? seasonChoices[0] ?? effectiveSeason;

  const renderPlayer = (entry: ComparisonPlayerSummary) => {
    const { player, positionChange, clubChange, byeBadge, injurySummary } = entry;
    const isWatched = watchedIds.has(player.id);
    const isQueued = queuedIds.has(player.id);
    const isWatchPending = pendingWatchlistIds.has(player.id);

    return (
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {onInspectPlayer ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInspectPlayer(player.id);
                }}
                className={cn(
                  textLinkStyles,
                  'inline-flex min-h-6 max-sm:min-h-11 cursor-pointer items-center break-words text-left text-sm'
                )}
              >
                {player.name}
              </button>
            ) : (
              <span className="block break-words text-sm font-semibold text-foreground">
                {player.name}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onRemovePlayer(player.id)}
            aria-label={`Remove ${player.name} from comparison`}
            className={cn(
              buttonStyles({ variant: 'ghost', size: 'sm' }),
              'size-8 max-sm:size-11 shrink-0 px-0'
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <ClubSquare club={player.club} />
          <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
            {player.position}
          </span>
          {positionChange.hasChanged && positionChange.badgeLabel ? (
            <span className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}>
              {positionChange.badgeLabel}
            </span>
          ) : null}
          {clubChange ? (
            <span
              className={badgeStyles({
                tone: 'neutral',
                size: 'xs',
                caps: false,
              })}
            >
              {clubChange.badgeLabel}
            </span>
          ) : null}
          {byeBadge ? (
            <span
              className={badgeStyles({
                tone: 'neutral',
                size: 'xs',
                caps: false,
              })}
            >
              {byeBadge}
            </span>
          ) : null}
          {injurySummary ? (
            <span
              className={badgeStyles({
                tone: 'warning',
                size: 'xs',
                caps: false,
              })}
            >
              {injurySummary}
            </span>
          ) : null}
        </div>

        {(canManageShortlist || canManageQueue) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {canManageShortlist && onToggleWatchlist ? (
              <button
                type="button"
                aria-pressed={isWatched}
                disabled={isWatchPending}
                onClick={() => onToggleWatchlist(player)}
                aria-label={`Watch ${player.name}`}
                className={cn(
                  buttonStyles({ variant: 'outline', size: 'sm' }),
                  'min-h-9 max-sm:min-h-11 gap-1 px-2 text-xs'
                )}
              >
                <Star
                  className="size-3.5"
                  aria-hidden="true"
                  fill={isWatched ? 'currentColor' : 'none'}
                />
                Watch
              </button>
            ) : null}
            {canManageQueue && onAddToQueue ? (
              isQueued ? (
                <span
                  className={badgeStyles({
                    tone: 'brand',
                    size: 'xs',
                    caps: false,
                  })}
                >
                  Queued
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isQueueMutationPending}
                  onClick={() => onAddToQueue(player)}
                  aria-label={`Queue ${player.name}`}
                  className={cn(
                    buttonStyles({ variant: 'outline', size: 'sm' }),
                    'min-h-9 max-sm:min-h-11 gap-1 px-2 text-xs'
                  )}
                >
                  <ListPlus className="size-3.5" aria-hidden="true" />
                  Queue
                </button>
              )
            ) : null}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-0 sm:p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          floatingStyles({ tone: 'light' }),
          'flex h-full max-h-full w-full max-w-5xl flex-col overflow-hidden bg-card text-foreground sm:h-auto sm:max-h-[90vh]'
        )}
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border px-4 py-4 max-md:flex-nowrap max-md:items-center max-md:gap-2 max-md:py-2 sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="heading-card text-foreground md:heading-section">
              Head-to-head player comparison
            </h2>
            <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
              Comparing {comparison.players.length}{' '}
              {comparison.players.length === 1 ? 'player' : 'players'} across{' '}
              {comparison.activeCategoryCount} active{' '}
              {comparison.activeCategoryCount === 1 ? 'category' : 'categories'}
              {effectiveSeason ? ` in ${effectiveSeason}` : ''}
              {puntedCategories.length > 0 ? ` (${puntedCategories.length} punted)` : ''}.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClearAll();
                onClose();
              }}
              className={buttonStyles({
                variant: 'ghost',
                size: 'sm',
                className: 'max-sm:min-h-11 max-md:whitespace-nowrap max-md:px-2',
              })}
            >
              Clear all
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close head-to-head player comparison"
              className={cn(buttonStyles({ size: 'sm' }), 'size-11 shrink-0 px-0')}
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 max-md:space-y-3 max-md:pt-3 max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {seasonChoices.length > 1 ? (
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Comparison season"
              >
                {seasonChoices.map((season) => {
                  const isPicked = effectiveSeason === season;
                  const subtitle = formatSeasonChipSubtitle(season, anchorYear);
                  return (
                    <button
                      key={season}
                      type="button"
                      aria-pressed={isPicked}
                      onClick={() => setSelectedSeason(season)}
                      className={cn(chipStyles({ picked: isPicked }), 'px-3 text-xs')}
                    >
                      <span>{season}</span>
                      {subtitle ? (
                        <span
                          className={cn(
                            'font-sans font-normal',
                            isPicked ? 'text-warning-foreground' : 'text-muted-foreground'
                          )}
                        >
                          {subtitle}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div />
            )}

            <div
              className="flex items-center gap-2"
              role="group"
              aria-label="Comparison stat basis"
            >
              <button
                type="button"
                aria-pressed={statBasis === 'perGame'}
                onClick={() => setStatBasis('perGame')}
                className={cn(chipStyles({ picked: statBasis === 'perGame' }), 'px-3 text-xs')}
              >
                Per game
              </button>
              <button
                type="button"
                aria-pressed={statBasis === 'totals'}
                onClick={() => setStatBasis('totals')}
                className={cn(chipStyles({ picked: statBasis === 'totals' }), 'px-3 text-xs')}
              >
                Season totals
              </button>
            </div>
          </div>

          {isPhone ? (
            <>
              <ul
                aria-label="Compared players"
                className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3"
              >
                {comparison.players.map((entry) => (
                  <li key={entry.player.id} className="min-w-0 text-xs">
                    {renderPlayer(entry)}
                  </li>
                ))}
              </ul>
              <PhoneComparisonTable comparison={comparison} formatZ={formatSignedZ} />
            </>
          ) : (
            <div className={tableStyles.frame}>
              <table className={cn(tableStyles.table, 'tabular-nums')}>
                <caption className="sr-only">
                  Side-by-side category comparison across pinned draft targets
                </caption>
                <thead>
                  <tr className={cn(tableStyles.headRow, 'bg-muted align-top')}>
                    <th scope="col" className={cn(tableStyles.th, 'min-w-[10rem]')}>
                      Category
                    </th>
                    {comparison.players.map((entry) => (
                      <th
                        key={entry.player.id}
                        scope="col"
                        className={cn(tableStyles.th, 'min-w-[12rem] text-left normal-case')}
                      >
                        {renderPlayer(entry)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className={tableStyles.row}>
                    <th scope="row" className={cn(tableStyles.td, 'font-semibold text-foreground')}>
                      Category wins
                    </th>
                    {comparison.players.map((entry) => (
                      <td key={entry.player.id} className={cn(tableStyles.td, 'font-semibold')}>
                        <span>
                          {entry.categoryWins} of {comparison.activeCategoryCount} won
                        </span>
                        {entry.categoryTies > 0 ? (
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                            ({entry.categoryTies} tied)
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>

                  <tr className={tableStyles.row}>
                    <th scope="row" className={cn(tableStyles.td, 'font-semibold text-foreground')}>
                      Statly Z
                    </th>
                    {comparison.players.map((entry) => (
                      <td
                        key={entry.player.id}
                        className={cn(
                          tableStyles.td,
                          entry.isOverallLeader && 'ground-tint text-foreground'
                        )}
                      >
                        <span className="font-semibold text-foreground">
                          {formatSignedZ(entry.statlyZScore)}
                        </span>
                        {entry.isOverallLeader ? (
                          <span
                            className={cn(
                              badgeStyles({ tone: 'neutral', size: 'xs', caps: false }),
                              'ml-2'
                            )}
                          >
                            Top Z
                          </span>
                        ) : null}
                        {entry.yoyZDelta !== null ? (
                          <span className="ml-2 text-xs font-medium text-muted-foreground">
                            ({formatSignedZ(entry.yoyZDelta)} YoY)
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>

                  <tr className={tableStyles.row}>
                    <th scope="row" className={cn(tableStyles.td, 'font-semibold text-foreground')}>
                      Positional VORP
                    </th>
                    {comparison.players.map((entry) => (
                      <td
                        key={entry.player.id}
                        className={cn(
                          tableStyles.td,
                          entry.isVorpLeader && 'ground-tint text-foreground'
                        )}
                      >
                        <span className="font-semibold text-foreground">
                          {formatSignedZ(entry.vorpScore)}
                        </span>
                        {entry.vorpPosition ? (
                          <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                            ({entry.vorpPosition})
                          </span>
                        ) : null}
                        {entry.isVorpLeader ? (
                          <span
                            className={cn(
                              badgeStyles({ tone: 'neutral', size: 'xs', caps: false }),
                              'ml-2'
                            )}
                          >
                            Top VORP
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>

                  <tr className={tableStyles.row}>
                    <th scope="row" className={cn(tableStyles.td, 'font-medium text-foreground')}>
                      Games played
                    </th>
                    {comparison.players.map((entry) => (
                      <td key={entry.player.id} className={cn(tableStyles.td, 'text-foreground')}>
                        <span>{entry.gamesPlayed}</span>
                        {entry.timeOnGroundPct !== null ? (
                          <span className="ml-2 text-xs text-muted-foreground">
                            ({entry.timeOnGroundPct.toFixed(1)}% TOG)
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>

                  {comparison.players.some(
                    (entry) => entry.adp !== null || entry.rosteredPct !== null
                  ) ? (
                    <tr className={tableStyles.row}>
                      <th scope="row" className={cn(tableStyles.td, 'font-medium text-foreground')}>
                        Consensus ADP
                      </th>
                      {comparison.players.map((entry) => (
                        <td key={entry.player.id} className={cn(tableStyles.td, 'text-foreground')}>
                          {entry.adp !== null ? (
                            <span>
                              ADP {entry.adp}
                              {entry.adpValueDelta !== null && Math.abs(entry.adpValueDelta) >= 4
                                ? ` (${entry.adpValueDelta > 0 ? `+${entry.adpValueDelta.toFixed(1)}` : entry.adpValueDelta.toFixed(1)})`
                                : ''}
                            </span>
                          ) : (
                            '—'
                          )}
                          {entry.rosteredPct !== null ? (
                            <span className="ml-2 text-xs text-muted-foreground">
                              · {entry.rosteredPct}% owned
                            </span>
                          ) : null}
                        </td>
                      ))}
                    </tr>
                  ) : null}

                  {comparison.rows.map((row) => (
                    <tr key={row.category} className={tableStyles.row}>
                      <th
                        scope="row"
                        className={cn(
                          tableStyles.td,
                          'font-medium text-foreground',
                          row.isPunted && 'text-muted-foreground line-through'
                        )}
                      >
                        <span>{row.label}</span>
                        {row.direction === 'LOW_WINS' ? (
                          <span className="ml-1.5 text-xs text-muted-foreground">(low wins)</span>
                        ) : null}
                      </th>
                      {row.cells.map((cell) => (
                        <td
                          key={cell.playerId}
                          className={cn(
                            tableStyles.td,
                            row.isPunted
                              ? 'text-muted-foreground line-through'
                              : cell.isWinner
                                ? 'ground-tint text-foreground'
                                : 'text-foreground'
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{cell.formattedValue}</span>
                            {cell.isWinner ? (
                              <span
                                className={badgeStyles({
                                  tone: 'neutral',
                                  size: 'xs',
                                  caps: false,
                                })}
                              >
                                Lead
                              </span>
                            ) : cell.isTiedTop ? (
                              <span
                                className={badgeStyles({
                                  tone: 'neutral',
                                  size: 'xs',
                                  caps: false,
                                })}
                              >
                                Tied
                              </span>
                            ) : null}
                            {cell.zScore !== null && !row.isPunted ? (
                              <span className="text-xs font-normal text-muted-foreground">
                                ({formatSignedZ(cell.zScore)} Z)
                              </span>
                            ) : null}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
