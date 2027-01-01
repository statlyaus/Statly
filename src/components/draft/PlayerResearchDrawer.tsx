'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Columns2, ExternalLink, ListCheck, ListPlus, Pin, Star, X } from 'lucide-react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { formatSignedZ } from '@/lib/formatters';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  floatingStyles,
  tableStyles,
} from '@/components/ui/controlStyles';
import { useFocusTrap } from '@/hooks/useAccessibility';
import { describeClubChange, describePositionChange } from '@/lib/players/positionChange';
import { formatByeRoundsBadge, formatInjurySummary } from '@/lib/players/positionalVorp';
import {
  formatWatchlistNote,
  MAX_WATCHLIST_NOTE_LENGTH,
  parseWatchlistNote,
  WATCHLIST_TAGS,
  type WatchlistTagKey,
} from '@/lib/players/watchlistNotes';
import { getStatlyZPresentation } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import type { DraftPlayer, DraftPlayerSeasonSummary } from '@/types/draft';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

import { formatComparisonStatValue } from './playerComparisonModel';
import {
  formatSeasonChipSubtitle,
  resolveTransferSourceClub,
  type ProjectedResearchPlayer,
  type StatDisplayBasis,
} from './playerResearchModel';
import { PickButton, type RowPick } from './PickButton';
import { PlayerMatchSplitsSection } from './PlayerMatchSplitsSection';
import type { PlayerMatchLogItem } from './playerMatchSplits';
import type { CategoryDirections } from './sortDraftPlayers';

export interface PlayerResearchDrawerProps {
  player: ProjectedResearchPlayer | null;
  onClose: () => void;
  visibleCategories: FantasyCategoryKey[];
  categoryDirections?: CategoryDirections;
  puntedCategories?: readonly FantasyCategoryKey[];
  initialStatBasis?: StatDisplayBasis;
  referenceYear?: number | null;
  isWatched: boolean;
  watchlistNote?: string;
  onSaveWatchlistNote?: (playerId: string, notes: string) => void | Promise<void>;
  isQueued: boolean;
  isWatchlistPending?: boolean;
  canManageShortlist?: boolean;
  canManageQueue?: boolean;
  onToggleWatchlist?: (player: DraftPlayer) => void;
  onToggleQueue?: (player: DraftPlayer) => void;
  /** The live draft's two-step pick; its button shows while the coach can make one. */
  pick?: RowPick;
  isCompared?: boolean;
  isCompareFull?: boolean;
  comparedCount?: number;
  onToggleCompare?: (playerId: string) => void;
  onOpenComparison?: () => void;
  initialMatches?: readonly PlayerMatchLogItem[];
}

function barFillPercent(zScore: number): number {
  const clamped = Math.min(Math.abs(zScore), 2.5);
  return Math.round((clamped / 2.5) * 100);
}

function buildSeasonColumns(player: ProjectedResearchPlayer): DraftPlayerSeasonSummary[] {
  if (player.recentSeasons && player.recentSeasons.length > 0) {
    return [...player.recentSeasons].sort((a, b) => b.season - a.season);
  }
  if (typeof player.statsSeason === 'number') {
    return [
      {
        season: player.statsSeason,
        club: player.seasonClub ?? player.club,
        gamesPlayed: player.gamesPlayed ?? 0,
        ...(typeof player.timeOnGroundPct === 'number'
          ? { timeOnGroundPct: player.timeOnGroundPct }
          : {}),
        stats: player.stats ?? {},
        seasonTotals: player.seasonTotals ?? {},
        statlyZScore: player.statlyZScore ?? 0,
        statlyZBreakdown: player.statlyZBreakdown ?? [],
        statlyZMissingCategories: player.statlyZMissingCategories ?? [],
      },
    ];
  }
  return [];
}

export function PlayerResearchDrawer({
  player,
  onClose,
  visibleCategories,
  categoryDirections = {},
  puntedCategories = [],
  initialStatBasis = 'perGame',
  referenceYear,
  isWatched,
  watchlistNote,
  onSaveWatchlistNote,
  isQueued,
  isWatchlistPending = false,
  canManageShortlist = true,
  canManageQueue = canManageShortlist,
  onToggleWatchlist,
  onToggleQueue,
  pick,
  isCompared = false,
  isCompareFull = false,
  comparedCount = 0,
  onToggleCompare,
  onOpenComparison,
  initialMatches,
}: PlayerResearchDrawerProps): React.JSX.Element | null {
  const titleId = useId();
  const noteInputId = useId();
  const [statBasis, setStatBasis] = useState<StatDisplayBasis>(initialStatBasis);
  const parsedInitialNote = parseWatchlistNote(watchlistNote);
  const [noteTag, setNoteTag] = useState<WatchlistTagKey | null>(parsedInitialNote.tag);
  const [noteText, setNoteText] = useState<string>(parsedInitialNote.text);
  const [noteSaving, setNoteSaving] = useState<boolean>(false);
  const [noteFeedback, setNoteFeedback] = useState<string | null>(null);
  const lastPlayerIdRef = useRef<string | null>(player?.id ?? null);
  const preserveLocalNoteRef = useRef<boolean>(false);
  const { confirm, dismiss, dialog: confirmDialog } = useConfirmDialog();
  const dialogRef = useFocusTrap<HTMLDivElement>(Boolean(player));

  useEffect(() => {
    setStatBasis(initialStatBasis);
  }, [initialStatBasis]);

  useEffect(() => {
    const nextPlayerId = player?.id ?? null;
    const switchedPlayer = lastPlayerIdRef.current !== nextPlayerId;
    lastPlayerIdRef.current = nextPlayerId;
    if (!switchedPlayer && preserveLocalNoteRef.current) {
      return;
    }
    preserveLocalNoteRef.current = false;
    const parsed = parseWatchlistNote(watchlistNote);
    setNoteTag(parsed.tag);
    setNoteText(parsed.text);
    setNoteFeedback(null);
    if (switchedPlayer) dismiss();
  }, [dismiss, player?.id, watchlistNote]);

  useEffect(() => {
    if (!player) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [player]);

  if (!player) return null;

  const hasUnsavedNote =
    canManageShortlist &&
    Boolean(onSaveWatchlistNote) &&
    formatWatchlistNote(noteTag, noteText) !==
      formatWatchlistNote(parsedInitialNote.tag, parsedInitialNote.text);
  const requestClose = async (then?: () => void): Promise<void> => {
    const close =
      !hasUnsavedNote ||
      (await confirm({
        title: 'Close without saving your note?',
        description: `Your changes to the note on ${player.name} will be lost.`,
        confirmLabel: 'Close without saving',
        cancelLabel: 'Keep editing',
        tone: 'danger',
      }));
    if (!close) return;
    onClose();
    then?.();
  };

  const positionChange = describePositionChange(player.position, player.previousPosition);
  const clubChange = describeClubChange(player.club, resolveTransferSourceClub(player));
  const injuryLabel = formatInjurySummary(player);
  const byeBadge = formatByeRoundsBadge(player.byeRounds);
  const seasonColumns = buildSeasonColumns(player);
  const anchorYear = referenceYear ?? seasonColumns[0]?.season ?? player.statsSeason ?? null;
  const puntedSet = new Set<FantasyCategoryKey>(puntedCategories);
  const activeStatlyZ = getStatlyZPresentation(player);
  const QueueIcon = isQueued ? ListCheck : ListPlus;
  const breakdownByCategory = new Map(
    (player.statlyZBreakdown ?? []).map((entry) => [entry.category, entry])
  );

  return (
    <>
      {confirmDialog}
      <div
        className="fixed inset-0 z-50 flex justify-end bg-overlay p-0 sm:p-4"
        role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) void requestClose();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') void requestClose();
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
            'flex h-full w-full max-w-2xl flex-col overflow-hidden bg-card text-foreground'
          )}
        >
          <header className="flex items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ClubSquare club={player.club} />
                <span className={badgeStyles({ tone: 'neutral', caps: false })}>
                  {player.position}
                </span>
                {positionChange.hasChanged && positionChange.transitionLabel ? (
                  <span className={badgeStyles({ tone: 'brand', caps: false })}>
                    {positionChange.transitionLabel}
                  </span>
                ) : null}
                {byeBadge ? (
                  <span className={badgeStyles({ tone: 'neutral', caps: false })}>{byeBadge}</span>
                ) : null}
                {injuryLabel ? (
                  <span className={badgeStyles({ tone: 'warning', caps: false })}>
                    {injuryLabel}
                  </span>
                ) : null}
              </div>
              <h2 id={titleId} className="heading-section mt-2 break-words text-foreground">
                {player.name}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Statly Z {activeStatlyZ.value}
                {typeof player.statsSeason === 'number' ? ` in ${player.statsSeason}` : ''}
                {typeof player.vorpScore === 'number' && (player.gamesPlayed ?? 0) > 0
                  ? ` · VORP ${formatSignedZ(player.vorpScore)}${player.vorpPosition ? ` (${player.vorpPosition})` : ''}`
                  : ''}
                {typeof player.yoyZDelta === 'number'
                  ? ` · ${formatSignedZ(player.yoyZDelta)} Z vs ${(player.statsSeason ?? 0) - 1}`
                  : ''}
                {typeof player.adp === 'number' ? ` · ADP ${player.adp}` : ''}
                {typeof player.rosteredPct === 'number' ? ` · ${player.rosteredPct}% owned` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void requestClose()}
              aria-label={`Close ${player.name} research drawer`}
              className={cn(buttonStyles({ size: 'sm' }), 'size-11 shrink-0 px-0')}
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
            {(positionChange.hasChanged || clubChange) && (
              <div className={cn(alertStyles({ tone: 'info' }), 'space-y-1 p-3.5 text-sm')}>
                {positionChange.hasChanged ? (
                  <p className="font-semibold">
                    Position change: {positionChange.transitionLabel} ({positionChange.detailLabel})
                  </p>
                ) : null}
                {clubChange ? <p>{clubChange.detailLabel}</p> : null}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {pick?.enabled ? <PickButton player={player} {...pick} /> : null}
                {canManageShortlist && onToggleWatchlist ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isWatchlistPending) onToggleWatchlist(player);
                    }}
                    aria-disabled={isWatchlistPending || undefined}
                    aria-pressed={isWatched}
                    className={buttonStyles({
                      variant: 'outline',
                      size: 'sm',
                      className: 'min-h-11',
                    })}
                  >
                    <Star
                      className="size-4"
                      aria-hidden="true"
                      fill={isWatched ? 'currentColor' : 'none'}
                    />
                    Watchlist
                  </button>
                ) : null}
                {canManageQueue && onToggleQueue ? (
                  <button
                    type="button"
                    onClick={() => onToggleQueue(player)}
                    aria-pressed={isQueued}
                    className={buttonStyles({
                      variant: 'outline',
                      size: 'sm',
                      className: 'min-h-11',
                    })}
                  >
                    <QueueIcon className="size-4" aria-hidden="true" />
                    Queue
                  </button>
                ) : null}
                {player.leagueStatus ? (
                  <span className={badgeStyles({ size: 'md', caps: false })}>
                    {player.leagueStatus.label}
                  </span>
                ) : null}
                {player.leagueStatus?.action ? (
                  <Link
                    href={player.leagueStatus.action.href}
                    aria-label={
                      player.leagueStatus.kind === 'yours'
                        ? undefined
                        : `${player.leagueStatus.action.label}${player.leagueStatus.kind === 'owned' ? ' for' : ''} ${player.name}`
                    }
                    className={buttonStyles({
                      variant: 'primary',
                      size: 'sm',
                      className: 'min-h-11',
                    })}
                  >
                    {player.leagueStatus.action.label}
                  </Link>
                ) : null}
                <Link
                  href={`/players/${encodeURIComponent(player.id)}`}
                  className={buttonStyles({ size: 'sm', className: 'min-h-11' })}
                >
                  Full player page
                  <ExternalLink className="size-4" aria-hidden="true" />
                </Link>
                {onToggleCompare ? (
                  <button
                    type="button"
                    aria-pressed={isCompared}
                    disabled={!isCompared && isCompareFull}
                    onClick={() => onToggleCompare(player.id)}
                    className={buttonStyles({
                      variant: 'outline',
                      size: 'sm',
                      className: 'min-h-11',
                    })}
                  >
                    <Pin className="size-4" aria-hidden="true" />
                    Pin to compare
                  </button>
                ) : null}
                {onOpenComparison && comparedCount >= 2 ? (
                  <button
                    type="button"
                    onClick={() => void requestClose(onOpenComparison)}
                    className={buttonStyles({
                      variant: 'outline',
                      size: 'sm',
                      className: 'min-h-11',
                    })}
                  >
                    <Columns2 className="size-4" aria-hidden="true" />
                    Compare ({comparedCount})
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2" role="group" aria-label="Stat display basis">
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

            {canManageShortlist && onSaveWatchlistNote ? (
              <section
                aria-labelledby={`${titleId}-notes`}
                className="space-y-3 border border-border bg-muted p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id={`${titleId}-notes`} className="text-sm font-semibold text-foreground">
                    Private tier, tag &amp; notes
                  </h3>
                  <span className="text-xs text-muted-foreground">Visible only to you</span>
                </div>
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Player tier or fade tag"
                >
                  {WATCHLIST_TAGS.map((meta) => {
                    const picked = noteTag === meta.key;
                    return (
                      <button
                        key={meta.key}
                        type="button"
                        aria-pressed={picked}
                        onClick={() => setNoteTag(picked ? null : meta.key)}
                        className={cn(chipStyles({ picked }), 'px-3 text-xs')}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label htmlFor={noteInputId} className={fieldLabelStyles}>
                    Scouting note
                  </label>
                  <textarea
                    id={noteInputId}
                    rows={2}
                    maxLength={MAX_WATCHLIST_NOTE_LENGTH}
                    value={noteText}
                    onChange={(event) => setNoteText(event.target.value)}
                    placeholder="Role notes, target round, or injury watch..."
                    className="mt-1 w-full rounded-cut border border-input bg-field p-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {noteFeedback ? (
                    <p role="status" className="text-xs font-medium text-muted-foreground">
                      {noteFeedback}
                    </p>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    aria-disabled={noteSaving || isWatchlistPending || undefined}
                    onClick={async () => {
                      if (noteSaving || isWatchlistPending) return;
                      setNoteSaving(true);
                      setNoteFeedback(null);
                      preserveLocalNoteRef.current = true;
                      try {
                        await onSaveWatchlistNote(
                          player.id,
                          formatWatchlistNote(noteTag, noteText)
                        );
                        preserveLocalNoteRef.current = false;
                        setNoteFeedback('Saved to your watchlist.');
                      } catch {
                        setNoteFeedback('Note could not be saved. Try again.');
                      } finally {
                        setNoteSaving(false);
                      }
                    }}
                    className={buttonStyles({
                      variant: 'outline',
                      size: 'sm',
                      className: 'min-h-11',
                    })}
                  >
                    {noteSaving ? 'Saving…' : 'Save note'}
                  </button>
                </div>
              </section>
            ) : null}

            <section aria-labelledby={`${titleId}-multiyear`}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h3 id={`${titleId}-multiyear`} className="heading-card text-foreground">
                  Multi-year comparison
                </h3>
                <span className="text-xs font-medium text-muted-foreground">
                  {statBasis === 'totals'
                    ? 'Season totals (percentages stay per-game)'
                    : 'Per-game averages'}
                </span>
              </div>

              {seasonColumns.length === 0 ? (
                <p className="border border-border bg-muted p-4 text-sm text-muted-foreground">
                  No recorded AFL season stats yet for {player.name}.
                </p>
              ) : (
                <div className={tableStyles.frame}>
                  <table className={cn(tableStyles.table, 'tabular-nums')}>
                    <caption className="sr-only">
                      Season-by-season stats for {player.name} across your league categories
                    </caption>
                    <thead>
                      <tr className={cn(tableStyles.headRow, 'bg-muted')}>
                        <th scope="col" className={tableStyles.th}>
                          Category
                        </th>
                        {seasonColumns.map((col) => {
                          const subtitle = formatSeasonChipSubtitle(col.season, anchorYear);
                          return (
                            <th
                              key={col.season}
                              scope="col"
                              className={cn(tableStyles.th, tableStyles.number)}
                            >
                              <span className="block text-foreground">{col.season}</span>
                              {subtitle ? (
                                <span className="block text-[0.6875rem] font-normal text-muted-foreground">
                                  {subtitle}
                                </span>
                              ) : null}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className={tableStyles.row}>
                        <th
                          scope="row"
                          className={cn(tableStyles.td, 'font-medium text-foreground')}
                        >
                          AFL club
                        </th>
                        {seasonColumns.map((col) => (
                          <td
                            key={col.season}
                            className={cn(
                              tableStyles.td,
                              tableStyles.number,
                              'text-muted-foreground'
                            )}
                          >
                            {col.club ?? (col.gamesPlayed > 0 ? player.club : '—')}
                          </td>
                        ))}
                      </tr>
                      <tr className={tableStyles.row}>
                        <th
                          scope="row"
                          className={cn(tableStyles.td, 'font-medium text-foreground')}
                        >
                          Games played
                        </th>
                        {seasonColumns.map((col) => (
                          <td
                            key={col.season}
                            className={cn(
                              tableStyles.td,
                              tableStyles.number,
                              'font-semibold text-foreground'
                            )}
                          >
                            {col.gamesPlayed}
                          </td>
                        ))}
                      </tr>
                      <tr className={tableStyles.row}>
                        <th
                          scope="row"
                          className={cn(tableStyles.td, 'font-medium text-foreground')}
                        >
                          Time on ground (TOG%)
                        </th>
                        {seasonColumns.map((col) => (
                          <td
                            key={col.season}
                            className={cn(
                              tableStyles.td,
                              tableStyles.number,
                              'text-muted-foreground'
                            )}
                          >
                            {col.gamesPlayed > 0 && typeof col.timeOnGroundPct === 'number'
                              ? `${col.timeOnGroundPct.toFixed(1)}%`
                              : '—'}
                          </td>
                        ))}
                      </tr>
                      <tr className={tableStyles.row}>
                        <th
                          scope="row"
                          className={cn(tableStyles.td, 'font-semibold text-foreground')}
                        >
                          Statly Z
                        </th>
                        {seasonColumns.map((col) => {
                          const hasData = col.gamesPlayed > 0 && col.statlyZBreakdown.length > 0;
                          const zValue = hasData
                            ? puntedSet.size > 0
                              ? col.statlyZBreakdown
                                  .filter((entry) => !puntedSet.has(entry.category))
                                  .reduce((sum, entry) => sum + entry.zScore, 0)
                              : col.statlyZScore
                            : null;
                          return (
                            <td
                              key={col.season}
                              className={cn(
                                tableStyles.td,
                                tableStyles.number,
                                'font-bold text-foreground'
                              )}
                            >
                              {zValue === null ? '—' : formatSignedZ(zValue)}
                            </td>
                          );
                        })}
                      </tr>
                      {visibleCategories.map((category) => {
                        const cat = FANTASY_CATEGORIES[category];
                        const isPunted = puntedSet.has(category);
                        const isLowWins = categoryDirections[category] === 'LOW_WINS';
                        return (
                          <tr key={category} className={tableStyles.row}>
                            <th
                              scope="row"
                              className={cn(
                                tableStyles.td,
                                'font-medium text-foreground',
                                isPunted && 'line-through text-muted-foreground'
                              )}
                            >
                              <span>{cat.label}</span>
                              {isLowWins ? (
                                <span className="ml-1.5 text-xs text-muted-foreground">
                                  (low wins)
                                </span>
                              ) : null}
                            </th>
                            {seasonColumns.map((col) => {
                              const source = statBasis === 'totals' ? col.seasonTotals : col.stats;
                              return (
                                <td
                                  key={col.season}
                                  className={cn(
                                    tableStyles.td,
                                    tableStyles.number,
                                    isPunted
                                      ? 'text-muted-foreground line-through'
                                      : 'text-foreground'
                                  )}
                                >
                                  {col.gamesPlayed > 0
                                    ? formatComparisonStatValue(
                                        source?.[category],
                                        category,
                                        statBasis
                                      )
                                    : '—'}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {visibleCategories.length > 0 && (
              <section aria-labelledby={`${titleId}-breakdown`}>
                <h3 id={`${titleId}-breakdown`} className="heading-card text-foreground">
                  Category Z-score breakdown
                  {typeof player.statsSeason === 'number' ? ` (${player.statsSeason})` : ''}
                </h3>
                <ul className="mt-3 divide-y divide-border border border-border bg-card px-4">
                  {visibleCategories.map((category) => {
                    const cat = FANTASY_CATEGORIES[category];
                    const entry = breakdownByCategory.get(category);
                    const isPunted = puntedSet.has(category);
                    const zScore = entry?.zScore ?? null;
                    const displayStat = formatComparisonStatValue(
                      (statBasis === 'totals' ? player.seasonTotals : player.stats)?.[category],
                      category,
                      statBasis
                    );
                    const toneClass =
                      zScore === null || isPunted
                        ? 'text-muted-foreground'
                        : zScore >= 0.5
                          ? 'text-success'
                          : zScore <= -0.5
                            ? 'text-warning-text'
                            : 'text-foreground';

                    return (
                      <li
                        key={category}
                        className="grid grid-cols-[minmax(0,1fr)_64px_76px] items-center gap-3 py-2.5 sm:grid-cols-[minmax(0,180px)_minmax(96px,1fr)_64px_76px]"
                      >
                        <span
                          className={cn(
                            'min-w-0 text-sm font-medium text-foreground',
                            isPunted && 'line-through text-muted-foreground'
                          )}
                        >
                          {cat.label}
                        </span>

                        <div className="hidden items-center sm:flex" aria-hidden="true">
                          <div className="grid h-2 w-full grid-cols-2 bg-muted">
                            <div className="flex justify-end border-r border-foreground">
                              {zScore !== null && zScore < 0 ? (
                                <div
                                  className="h-full bg-warning-text"
                                  style={{ width: `${barFillPercent(zScore)}%` }}
                                />
                              ) : null}
                            </div>
                            <div className="flex justify-start">
                              {zScore !== null && zScore > 0 ? (
                                <div
                                  className="h-full bg-primary"
                                  style={{ width: `${barFillPercent(zScore)}%` }}
                                />
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <span className="text-right text-sm font-semibold tabular-nums text-foreground">
                          {displayStat}
                        </span>

                        <span
                          className={cn('text-right text-xs font-semibold tabular-nums', toneClass)}
                        >
                          {zScore === null ? '—' : `${formatSignedZ(zScore)} Z`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <PlayerMatchSplitsSection
              playerId={player.id}
              playerName={player.name}
              defaultSeason={player.statsSeason}
              visibleCategories={visibleCategories}
              puntedCategories={puntedCategories}
              initialMatches={initialMatches}
            />
          </div>
        </div>
      </div>
    </>
  );
}
