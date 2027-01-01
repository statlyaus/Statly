'use client';

import { memo, useMemo, useRef, useState, type ReactElement } from 'react';
import { Search, Star, X } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/utils';
import {
  getEffectiveOverall,
  type getTeamRosterAllocation,
  type PracticeCategory,
  type PracticeCategoryKey,
  type PracticeDraftPlayer,
} from '@/lib/draft/practiceDraftEngine';
import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';
import {
  formatByeRounds,
  formatOverall,
  formatStat,
  POSITION_FILTERS,
  zBadgeClass,
  type PositionFilter,
  type SortKey,
} from './practiceDraftHelpers';

type RosterAllocation = ReturnType<typeof getTeamRosterAllocation>;

interface PracticeDraftPlayerPoolProps {
  inspectedPlayer: PracticeDraftPlayer | null;
  inspectedPlayerId: string | null;
  filteredPlayers: PracticeDraftPlayer[];
  /** Players nobody has drafted yet, before any filter. */
  availableCount: number;
  visibleLimit: number;
  allClubs: string[];
  search: string;
  positionFilter: PositionFilter;
  clubFilter: string;
  hideUnranked: boolean;
  sortKey: SortKey;
  categories: readonly PracticeCategory[];
  puntedCategories: PracticeCategoryKey[];
  queueIds: string[];
  cheatSheetIds: string[];
  useCheatSheetOrder: boolean;
  isUserTurn: boolean;
  userRosterAllocation: RosterAllocation | null;
  checkUserRosterFit: (position: string) => { allowed: boolean; reason?: string };
  onSearchChange: (value: string) => void;
  onPositionFilterChange: (pos: PositionFilter) => void;
  onClubFilterChange: (club: string) => void;
  onHideUnrankedChange: (hide: boolean) => void;
  onClearFilters: () => void;
  onSortKeyChange: (key: SortKey) => void;
  onToggleUseCheatSheetOrder: () => void;
  onToggleInspectPlayer: (playerId: string | null) => void;
  onToggleCheatSheet: (playerId: string) => void;
  onToggleQueue: (playerId: string) => void;
  onDraftPlayer: (player: PracticeDraftPlayer) => void;
  onShowMore: () => void;
}

/** Memoized: the pick clock re-renders the room every second, and this table shows none of it. */
export const PracticeDraftPlayerPool = memo(function PracticeDraftPlayerPool({
  inspectedPlayer,
  inspectedPlayerId,
  filteredPlayers,
  availableCount,
  visibleLimit,
  allClubs,
  search,
  positionFilter,
  clubFilter,
  hideUnranked,
  sortKey,
  categories,
  puntedCategories,
  queueIds,
  cheatSheetIds,
  useCheatSheetOrder,
  isUserTurn,
  userRosterAllocation,
  checkUserRosterFit,
  onSearchChange,
  onPositionFilterChange,
  onClubFilterChange,
  onHideUnrankedChange,
  onClearFilters,
  onSortKeyChange,
  onToggleUseCheatSheetOrder,
  onToggleInspectPlayer,
  onToggleCheatSheet,
  onToggleQueue,
  onDraftPlayer,
  onShowMore,
}: PracticeDraftPlayerPoolProps): ReactElement {
  // Leaving the room unmounts this table, so the next draft starts best first again.
  const [sortReversed, setSortReversed] = useState(false);
  const isCheatSheetOrder = useCheatSheetOrder && cheatSheetIds.length > 0 && sortKey === 'rank';
  const isReversed = sortReversed && !isCheatSheetOrder;

  const hasFilters =
    search.trim() !== '' || positionFilter !== 'ALL' || clubFilter !== 'ALL' || hideUnranked;
  const countRef = useRef<HTMLParagraphElement>(null);
  const handleClearFilters = () => {
    onClearFilters();
    // The button goes once nothing is filtered, so keyboard focus moves to the new count.
    countRef.current?.focus();
  };

  const totalLabel = `${categories.length}-Cat Z`;
  // Hitouts get a column of their own unless the league scores them.
  const showHitouts = !categories.some((cat) => cat.key === 'hitouts');
  const columns: { key: SortKey; label: string; title: string; lowWins?: true }[] = [
    {
      key: 'rank',
      label: puntedCategories.length > 0 ? 'Punt Z' : totalLabel,
      title: 'Effective Z-score total',
    },
    { key: 'games', label: 'G', title: 'Games played' },
    { key: 'disposals', label: 'DISP', title: 'Disposals / game' },
    ...categories.map(({ key, short, label, lowWins }) => ({
      key,
      label: short,
      title: `${label} / game${lowWins ? ' (lowest wins)' : ''}`,
      lowWins,
    })),
    ...(showHitouts ? [{ key: 'hitouts' as const, label: 'HO', title: 'Hitouts / game' }] : []),
  ];

  // The list arrives best first. Reversed, players with no value for the column still come last.
  const orderedPlayers = useMemo(() => {
    if (!isReversed) return filteredPlayers;
    const hasValue = (player: PracticeDraftPlayer) =>
      sortKey === 'rank'
        ? getEffectiveOverall(player, puntedCategories) !== null
        : Number.isFinite(sortKey === 'games' ? player.games || null : player.perGame?.[sortKey]);
    return [
      ...filteredPlayers.filter(hasValue).reverse(),
      ...filteredPlayers.filter((player) => !hasValue(player)),
    ];
  }, [filteredPlayers, isReversed, puntedCategories, sortKey]);

  const handleSort = (key: SortKey) => {
    if (key !== sortKey) {
      setSortReversed(false);
      onSortKeyChange(key);
    } else if (!isCheatSheetOrder) {
      setSortReversed((current) => !current);
    }
  };

  return (
    <section className="flex min-w-0 flex-col rounded-cut border border-border bg-card p-3.5 lg:col-span-8 xl:col-span-9">
      {/* Click-to-inspect player category breakdown */}
      {inspectedPlayer && (
        <div className="mb-3 rounded-cut border border-foreground bg-muted p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <ClubSquare club={inspectedPlayer.club} />
              <span className="font-semibold">
                #{inspectedPlayer.rank} {inspectedPlayer.name}
              </span>
              <span className="rounded bg-card px-2 py-0.5 text-xs font-semibold">
                {inspectedPlayer.position}
              </span>
              <span className="text-xs text-muted-foreground">
                {inspectedPlayer.games || 0}G ·{' '}
                {puntedCategories.length > 0 ? 'Punt Z' : totalLabel}{' '}
                <strong className="text-foreground">
                  {formatOverall(getEffectiveOverall(inspectedPlayer, puntedCategories))}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!isUserTurn || !checkUserRosterFit(inspectedPlayer.position).allowed}
                onClick={() => onDraftPlayer(inspectedPlayer)}
                className={buttonStyles({ variant: 'primary', size: 'sm' })}
              >
                Draft {inspectedPlayer.name.split(' ')[0]}
              </button>
              <button
                type="button"
                onClick={() => onToggleInspectPlayer(null)}
                aria-label="Close player breakdown"
                className={buttonStyles({ size: 'sm' })}
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:grid-cols-9">
            {categories.map((cat) => {
              const pg = inspectedPlayer.perGame?.[cat.key];
              const z = inspectedPlayer.categoryZ?.[cat.key];
              const isPunted = puntedCategories.includes(cat.key);
              return (
                <div
                  key={cat.key}
                  className="rounded-lg border border-border bg-card px-2 py-1.5 text-center text-xs"
                >
                  <div
                    className={`font-semibold text-muted-foreground ${
                      isPunted ? 'line-through' : ''
                    }`}
                  >
                    {cat.short}
                  </div>
                  <div className="mt-0.5 font-bold tabular-nums">{formatStat(pg)}</div>
                  <div className={`text-xs tabular-nums ${zBadgeClass(z, isPunted)}`}>
                    {formatOverall(z ?? null)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search player or club…"
            aria-label="Search available players"
            className={cn(fieldStyles({ size: 'sm' }), 'pl-9')}
          />
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by position">
          {POSITION_FILTERS.map((pos) => {
            const posUnavailable =
              Boolean(userRosterAllocation?.benchFull) &&
              pos !== 'ALL' &&
              !checkUserRosterFit(pos).allowed;
            return (
              <button
                key={pos}
                type="button"
                aria-pressed={positionFilter === pos}
                title={posUnavailable ? `${pos} and bench are full` : undefined}
                onClick={() => onPositionFilterChange(pos)}
                className={buttonStyles({
                  variant: positionFilter === pos ? 'primary' : 'outline',
                  size: 'sm',
                  className: posUnavailable ? 'opacity-50' : '',
                })}
              >
                {pos}
              </button>
            );
          })}
        </div>

        <select
          aria-label="Filter by AFL club"
          value={clubFilter}
          onChange={(event) => onClubFilterChange(event.target.value)}
          className={cn(fieldStyles({ size: 'sm' }), 'w-auto px-2.5 text-xs')}
        >
          <option value="ALL">All clubs</option>
          {allClubs.map((club) => (
            <option key={club} value={club}>
              {club}
            </option>
          ))}
        </select>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={hideUnranked}
            onChange={(event) => onHideUnrankedChange(event.target.checked)}
            className="rounded border-border"
          />
          Ranked only
        </label>

        <button
          type="button"
          aria-pressed={useCheatSheetOrder}
          onClick={onToggleUseCheatSheetOrder}
          disabled={cheatSheetIds.length === 0}
          title="Sort board and auto-pick by your saved custom Cheat Sheet"
          className={buttonStyles({
            variant: useCheatSheetOrder ? 'primary' : 'outline',
            size: 'sm',
          })}
        >
          <Star className="size-3.5" aria-hidden="true" />
          My Sheet ({cheatSheetIds.length})
        </button>
      </div>

      <div className="mt-2 flex min-h-8 items-center gap-3 text-xs text-muted-foreground max-md:min-h-11">
        <p ref={countRef} tabIndex={-1} className="tabular-nums">
          {hasFilters
            ? `${filteredPlayers.length} of ${availableCount} players`
            : `${availableCount} players`}
        </p>
        {hasFilters && filteredPlayers.length > 0 ? (
          <button
            type="button"
            onClick={handleClearFilters}
            className={buttonStyles({ size: 'sm' })}
          >
            <X className="size-4" aria-hidden="true" />
            Clear filters
          </button>
        ) : null}
      </div>

      {hasFilters && filteredPlayers.length === 0 ? (
        <EmptyState
          message="No players match your filters."
          action={
            <button type="button" onClick={handleClearFilters} className={buttonStyles()}>
              Clear filters
            </button>
          }
        />
      ) : (
        <div className="-mr-3 mt-2 max-h-[60vh] overflow-auto [scrollbar-gutter:stable]">
          <table className="w-full min-w-[840px] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-border bg-card text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-2">
                  #
                </th>
                <th scope="col" className="py-2 pr-2">
                  Player
                </th>
                <th scope="col" className="py-2 pr-2">
                  Pos
                </th>
                <th scope="col" className="py-2 pr-2">
                  Bye
                </th>
                {columns.map((col) => {
                  const isPuntedCol = puntedCategories.includes(col.key as PracticeCategoryKey);
                  const isSorted = sortKey === col.key && !isCheatSheetOrder;
                  // Best first is lowest first where the lowest wins.
                  const isAscending = isReversed !== Boolean(col.lowWins);
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={isSorted ? (isAscending ? 'ascending' : 'descending') : undefined}
                      className="py-2 pr-1.5 text-right"
                    >
                      <button
                        type="button"
                        title={`Sort by ${col.title}`}
                        onClick={() => handleSort(col.key)}
                        className={buttonStyles({
                          variant: 'outline',
                          size: 'sm',
                          className: `h-auto gap-1 whitespace-nowrap border-0 bg-transparent px-1 py-0.5 text-xs ${
                            sortKey === col.key
                              ? 'font-bold text-foreground underline'
                              : 'font-normal text-muted-foreground'
                          } ${isPuntedCol ? 'line-through' : ''}`,
                        })}
                      >
                        {col.label}
                        {isSorted ? (
                          <span aria-hidden="true">{isAscending ? '▲' : '▼'}</span>
                        ) : null}
                      </button>
                    </th>
                  );
                })}
                <th
                  scope="col"
                  className="sticky right-0 z-20 bg-card py-2 pl-2 pr-4 text-right shadow-[-1px_0_0_0_var(--border)]"
                >
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {orderedPlayers.slice(0, visibleLimit).map((player) => {
                const fitCheck = checkUserRosterFit(player.position);
                const isQueued = queueIds.includes(player.id);
                const isInspected = inspectedPlayerId === player.id;
                const effZ = getEffectiveOverall(player, puntedCategories);
                const overallColor =
                  effZ === null
                    ? 'text-muted-foreground'
                    : effZ >= 6
                      ? 'font-bold text-success'
                      : effZ >= 0
                        ? 'font-semibold text-foreground'
                        : 'text-muted-foreground';
                return (
                  <tr
                    key={player.id}
                    className={`group ${isInspected ? 'bg-muted' : 'hover:bg-muted'} ${
                      !fitCheck.allowed ? 'opacity-50' : ''
                    }`}
                  >
                    <td className="py-2 pr-2 tabular-nums text-muted-foreground">{player.rank}</td>
                    <td className="py-2 pr-2">
                      <button
                        type="button"
                        onClick={() => onToggleInspectPlayer(isInspected ? null : player.id)}
                        className={buttonStyles({
                          variant: 'outline',
                          size: 'sm',
                          className: 'h-auto border-0 bg-transparent p-0 text-left',
                        })}
                      >
                        <ClubSquare club={player.club} />
                        <span className="font-semibold text-foreground hover:underline">
                          {player.name}
                        </span>
                      </button>
                    </td>
                    <td className="py-2 pr-2">
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                        {player.position}
                      </span>
                    </td>
                    <td className="py-2 pr-2 text-xs tabular-nums text-muted-foreground">
                      {formatByeRounds(player.byeRounds)}
                    </td>
                    <td className={`py-2 pr-1.5 text-right tabular-nums ${overallColor}`}>
                      {formatOverall(effZ)}
                    </td>
                    <td className="py-2 pr-1.5 text-right tabular-nums text-muted-foreground">
                      {player.games || '—'}
                    </td>
                    <td className="py-2 pr-1.5 text-right font-medium tabular-nums">
                      {formatStat(player.perGame?.disposals)}
                    </td>
                    {categories.map((cat) => {
                      const isPunted = puntedCategories.includes(cat.key);
                      return (
                        <td key={cat.key} className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.[cat.key], isPunted)}>
                            {formatStat(player.perGame?.[cat.key])}
                          </span>
                        </td>
                      );
                    })}
                    {showHitouts ? (
                      <td className="py-2 pr-1.5 text-right tabular-nums text-muted-foreground">
                        {formatStat(player.perGame?.hitouts)}
                      </td>
                    ) : null}
                    <td
                      className={`sticky right-0 z-[1] py-2 pl-2 pr-4 text-right shadow-[-1px_0_0_0_var(--border)] ${
                        isInspected ? 'bg-muted' : 'bg-card group-hover:bg-muted'
                      }`}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleCheatSheet(player.id)}
                          aria-label={
                            cheatSheetIds.includes(player.id)
                              ? `Remove ${player.name} from cheat sheet`
                              : `Save ${player.name} to cheat sheet`
                          }
                          title={
                            cheatSheetIds.includes(player.id)
                              ? 'Saved on your Cheat Sheet'
                              : 'Save to your Cheat Sheet'
                          }
                          className={buttonStyles({
                            variant: cheatSheetIds.includes(player.id) ? 'primary' : 'outline',
                            size: 'sm',
                          })}
                        >
                          <Star className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={!isQueued && !fitCheck.allowed}
                          onClick={() => onToggleQueue(player.id)}
                          title={
                            isQueued
                              ? 'Remove from queue'
                              : !fitCheck.allowed
                                ? fitCheck.reason
                                : 'Add to queue'
                          }
                          className={buttonStyles({
                            variant: isQueued ? 'primary' : 'outline',
                            size: 'sm',
                          })}
                        >
                          {isQueued ? 'Queued' : '+Q'}
                        </button>
                        <button
                          type="button"
                          disabled={!isUserTurn || !fitCheck.allowed}
                          title={
                            !fitCheck.allowed
                              ? fitCheck.reason
                              : !isUserTurn
                                ? 'Wait for your turn'
                                : userRosterAllocation?.benchFull &&
                                    userRosterAllocation.unfilledPositions.length > 0 &&
                                    !userRosterAllocation.unfilledPositions.some((pos) =>
                                      positionSuitsSlot(player.position, pos)
                                    )
                                  ? `Draft ${player.name} (shifts a dual-position player to open a spot)`
                                  : `Draft ${player.name}`
                          }
                          onClick={() => onDraftPlayer(player)}
                          className={buttonStyles({ variant: 'primary', size: 'sm' })}
                        >
                          {fitCheck.allowed ? 'Draft' : 'No spot'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredPlayers.length > visibleLimit && (
            <div className="mt-3 text-center">
              <button type="button" onClick={onShowMore} className={buttonStyles()}>
                Show more ({filteredPlayers.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
