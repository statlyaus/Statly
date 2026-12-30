'use client';

import React, { useMemo, useOptimistic, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';

import {
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  focusInset,
  tableStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { PLAYER_POSITION_OPTIONS } from '@/lib/players/nineCategoryTable';
import { cn } from '@/lib/utils';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import {
  FANTASY_CATEGORIES,
  formatStatValue,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

import {
  activePunts,
  buildRankingsHref,
  computeWorkbenchRows,
  formatRankDelta,
  formatZScore,
  minGamesOptionsFor,
  RANKINGS_WINDOW_OPTIONS,
  togglePuntedCategory,
  type RankingsDisplayMode,
  type RankingsSortDir,
  type RankingsSortKey,
  type RankingsWindow,
  type RankingsWorkbenchPlayer,
} from './rankingsWorkbenchModel';
import { statTierFor } from './statTiers';

export type PlayerCategoryRanking = RankingsWorkbenchPlayer;

export interface RankingsLeagueOption {
  id: string;
  name: string;
}

interface Props {
  players: PlayerCategoryRanking[];
  seasons?: number[];
  season?: number | null;
  period?: RankingsWindow;
  categories?: readonly FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  leagueOptions?: readonly RankingsLeagueOption[];
  selectedLeagueId?: string | null;
}

const RANK_SORT = { key: 'rank', dir: 'asc' } as const;

function NineCategoryRankingsTable({
  players,
  seasons = [],
  season = null,
  period = 'season',
  categories = REAL_DATA_NINE_CATEGORY_PRESET,
  categoryDirections,
  leagueOptions = [],
  selectedLeagueId = null,
}: Props): React.JSX.Element {
  const router = useRouter();
  const [isLoading, startNavigation] = useTransition();
  // What the Window, Season and League selects show while the new rankings load.
  const [view, setView] = useOptimistic({ season, period, leagueId: selectedLeagueId });
  const [query, setQuery] = useState('');
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [dppOnly, setDppOnly] = useState(false);
  const [chosenMinGames, setMinGames] = useState(0);
  const [displayMode, setDisplayMode] = useState<RankingsDisplayMode>('perGame');
  const [puntedCategories, setPuntedCategories] = useState<FantasyCategoryKey[]>([]);
  const [chosenSort, setSort] = useState<{ key: RankingsSortKey; dir: RankingsSortDir }>(RANK_SORT);

  // These choices outlive a change of window or league, so use each only where it still fits.
  const minGamesOptions = minGamesOptionsFor(period);
  const minGames = Math.min(chosenMinGames, minGamesOptions[minGamesOptions.length - 1].value);
  const sortFits =
    !(chosenSort.key in FANTASY_CATEGORIES) ||
    categories.includes(chosenSort.key as FantasyCategoryKey);
  const { key: sortKey, dir: sortDir } = sortFits ? chosenSort : RANK_SORT;

  const categoryColumns = useMemo(
    () =>
      categories.map((key) => ({
        key,
        label: FANTASY_CATEGORIES[key].label,
        shortLabel: FANTASY_CATEGORIES[key].shortLabel ?? FANTASY_CATEGORIES[key].label,
        isLowWins: categoryDirections?.[key] === 'LOW_WINS',
      })),
    [categories, categoryDirections]
  );

  const puntedSet = useMemo(
    () => new Set(activePunts(puntedCategories, categories)),
    [categories, puntedCategories]
  );

  const activeCategoryCount = categories.length - puntedSet.size;

  const filteredRows = useMemo(
    () =>
      computeWorkbenchRows({
        players,
        categories,
        puntedCategories,
        positionFilter,
        dppOnly,
        minGames,
        query,
        sortKey,
        sortDir,
      }),
    [
      categories,
      dppOnly,
      minGames,
      players,
      positionFilter,
      puntedCategories,
      query,
      sortDir,
      sortKey,
    ]
  );

  const sortBy = (key: RankingsSortKey) => {
    const nextDir: RankingsSortDir =
      key === sortKey
        ? sortDir === 'asc'
          ? 'desc'
          : 'asc'
        : key === 'rank' || key === 'playerName'
          ? 'asc'
          : 'desc';
    setSort({ key, dir: nextDir });
  };

  const ariaSort = (key: RankingsSortKey) =>
    key === sortKey ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined;

  const sortButton = (key: RankingsSortKey, label: string, content: ReactNode) => (
    <button
      type="button"
      onClick={() => sortBy(key)}
      aria-label={label}
      className={`-mx-2 inline-flex min-h-11 items-center gap-1 px-2 font-semibold hover:text-foreground ${focusInset}`}
    >
      <span aria-hidden="true">{content}</span>
      {key === sortKey ? <span aria-hidden="true">{sortDir === 'asc' ? '▲' : '▼'}</span> : null}
    </button>
  );

  const navigateWith = (change: Partial<typeof view>) => {
    const next = { ...view, ...change };
    startNavigation(() => {
      setView(next);
      router.push(buildRankingsHref(next), { scroll: false });
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(auto-fit,minmax(140px,1fr))] sm:items-end">
        <label className={fieldLabelStyles}>
          <span>Search rankings</span>
          <span className="relative block">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search player or club"
              className={cn(fieldStyles(), 'pl-10')}
            />
          </span>
        </label>

        <label className={fieldLabelStyles}>
          <span>Filter by position</span>
          <select
            value={positionFilter}
            onChange={(event) => setPositionFilter(event.target.value)}
            className={fieldStyles()}
          >
            <option value="ALL">All positions</option>
            {PLAYER_POSITION_OPTIONS.map((position) => (
              <option key={position} value={position}>
                {position}
              </option>
            ))}
          </select>
        </label>

        <label className={fieldLabelStyles}>
          <span>Minimum games</span>
          <select
            value={minGames}
            onChange={(event) => setMinGames(Number(event.target.value))}
            className={fieldStyles()}
          >
            {minGamesOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className={fieldLabelStyles}>
          <span>Window</span>
          <select
            value={view.period}
            onChange={(event) => navigateWith({ period: event.target.value as RankingsWindow })}
            className={fieldStyles()}
          >
            {RANKINGS_WINDOW_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {seasons.length > 0 ? (
          <label className={fieldLabelStyles}>
            <span>Season</span>
            <select
              value={view.season ?? seasons[0]}
              onChange={(event) => navigateWith({ season: Number(event.target.value) })}
              className={fieldStyles()}
            >
              {seasons.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {leagueOptions.length > 0 ? (
          <label className={fieldLabelStyles}>
            <span>League categories</span>
            <select
              value={view.leagueId ?? ''}
              onChange={(event) => navigateWith({ leagueId: event.target.value || null })}
              className={fieldStyles()}
            >
              <option value="">Statly 9-cat standard</option>
              {leagueOptions.map((league) => (
                <option key={league.id} value={league.id}>
                  {league.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={dppOnly}
            onClick={() => setDppOnly((current) => !current)}
            className={chipStyles({ picked: dppOnly, tone: 'ink' })}
          >
            <span>
              <abbr title="Dual-position player" className="no-underline">
                DPP
              </abbr>{' '}
              only
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Display">
          <span className="text-sm font-medium text-muted-foreground">Display</span>
          <button
            type="button"
            aria-pressed={displayMode === 'perGame'}
            onClick={() => setDisplayMode('perGame')}
            className={chipStyles({ picked: displayMode === 'perGame', tone: 'ink' })}
          >
            Per-game
          </button>
          <button
            type="button"
            aria-pressed={displayMode === 'zScore'}
            onClick={() => setDisplayMode('zScore')}
            className={chipStyles({ picked: displayMode === 'zScore', tone: 'ink' })}
          >
            Z-score
          </button>
        </div>
      </div>

      <fieldset className="space-y-2 border-0 p-0">
        <div className="flex flex-wrap items-center gap-2">
          <legend className="text-sm font-medium text-foreground">Punt categories</legend>
          {puntedSet.size > 0 ? (
            <button
              type="button"
              onClick={() => setPuntedCategories([])}
              className={buttonStyles({ variant: 'ghost', size: 'sm' })}
            >
              Reset punts
            </button>
          ) : null}
          {activeCategoryCount === 1 ? (
            <span className="text-xs text-muted-foreground">
              Keep at least one active category.
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {categoryColumns.map(({ key, label, shortLabel }) => {
            const isPunted = puntedSet.has(key);
            const isLastActive = !isPunted && activeCategoryCount <= 1;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isPunted}
                aria-label={`${shortLabel}, punt ${label}`}
                disabled={isLastActive}
                onClick={() =>
                  setPuntedCategories((current) => togglePuntedCategory(current, key, categories))
                }
                className={cn(
                  chipStyles({ picked: isPunted }),
                  isLastActive &&
                    'cursor-not-allowed border-dashed border-muted-foreground text-muted-foreground'
                )}
              >
                <abbr title={label} className={cn('no-underline', isPunted && 'line-through')}>
                  {shortLabel}
                </abbr>
              </button>
            );
          })}
        </div>
      </fieldset>

      <p className="text-sm font-medium text-muted-foreground" aria-live="polite">
        {isLoading ? (
          'Loading rankings…'
        ) : (
          <>
            Showing {filteredRows.length} of {players.length}{' '}
            {players.length === 1 ? 'player' : 'players'}
            {puntedSet.size > 0
              ? ` (${activeCategoryCount} of ${categories.length} categories active)`
              : ''}
          </>
        )}
      </p>

      {filteredRows.length === 0 ? (
        <EmptyState
          title={players.length === 0 ? 'No rankings available yet' : 'No matching players'}
          headingLevel={2}
          message={
            players.length === 0
              ? 'Season stats have not been recorded for this season yet.'
              : 'Try clearing your search or adjusting your position, DPP, or minimum games filters.'
          }
        />
      ) : (
        <div className={cn(tableStyles.frame, 'relative overflow-hidden print:overflow-visible')}>
          <div
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
            tabIndex={0}
            role="region"
            aria-label="Category player rankings"
            className="overflow-x-auto [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 lg:max-h-[80vh] lg:overflow-auto print:max-h-none print:overflow-visible"
          >
            <table aria-busy={isLoading} className={cn(tableStyles.table, 'min-w-full')}>
              <caption className="sr-only">Category player rankings table</caption>
              <thead className="sticky top-0 z-10 border-b-[1.5px] border-foreground bg-muted print:static">
                <tr
                  className={cn(tableStyles.headRow, 'border-b-[1.5px] border-foreground bg-muted')}
                >
                  <th
                    scope="col"
                    aria-sort={ariaSort('rank')}
                    className={cn(
                      tableStyles.th,
                      tableStyles.number,
                      'bg-muted px-3 py-0 align-middle'
                    )}
                  >
                    {sortButton('rank', 'Rank', 'Rank')}
                  </th>
                  {/* Player stays pinned on sideways scroll; Rank scrolls under it. */}
                  <th
                    scope="col"
                    aria-sort={ariaSort('playerName')}
                    className={cn(
                      tableStyles.th,
                      'sticky left-0 z-20 bg-muted px-3 py-0 align-middle shadow-[1px_0_0_0_var(--border)]'
                    )}
                  >
                    {sortButton('playerName', 'Player', 'Player')}
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'bg-muted px-3')}>
                    Team
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'bg-muted px-3')}>
                    <abbr title="Position" className="no-underline">
                      Pos
                    </abbr>
                  </th>
                  <th
                    scope="col"
                    aria-sort={ariaSort('games')}
                    className={cn(
                      tableStyles.th,
                      tableStyles.number,
                      'bg-muted px-3 py-0 align-middle'
                    )}
                  >
                    {sortButton('games', 'Games', 'Games')}
                  </th>
                  <th
                    scope="col"
                    aria-sort={ariaSort('overall')}
                    className={cn(
                      tableStyles.th,
                      tableStyles.number,
                      'bg-muted px-3 py-0 align-middle'
                    )}
                  >
                    {sortButton('overall', 'Overall', 'Overall')}
                  </th>
                  {categoryColumns.map(({ key, label, shortLabel, isLowWins }) => {
                    const isPunted = puntedSet.has(key);
                    return (
                      <th
                        key={key}
                        scope="col"
                        aria-sort={ariaSort(key)}
                        className={cn(
                          tableStyles.th,
                          tableStyles.number,
                          'bg-muted px-2 py-0 align-middle'
                        )}
                      >
                        {sortButton(
                          key,
                          `${shortLabel}, ${label}${isPunted ? ', punted' : ''}`,
                          <abbr
                            title={isLowWins ? `${label} (lower is better)` : label}
                            className={cn(
                              'no-underline',
                              isPunted && 'line-through text-muted-foreground'
                            )}
                          >
                            {shortLabel}
                          </abbr>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="bg-card">
                {filteredRows.map((row) => {
                  const { player, effectiveRank, effectiveOverall, rankDelta } = row;
                  const deltaText = formatRankDelta(rankDelta);
                  return (
                    <tr key={player.playerId} className={cn(tableStyles.row, 'hover:bg-muted')}>
                      <td
                        className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}
                      >
                        <span className="text-sm font-bold text-foreground">{effectiveRank}</span>
                        {deltaText ? (
                          <span
                            className={cn(
                              'ml-1.5 text-xs font-semibold tabular-nums',
                              rankDelta > 0 ? 'text-success' : 'text-destructive-text'
                            )}
                          >
                            <span aria-hidden="true">{deltaText}</span>
                            <span className="sr-only">
                              {rankDelta > 0 ? ` up ${rankDelta}` : ` down ${Math.abs(rankDelta)}`}
                            </span>
                          </span>
                        ) : null}
                      </td>
                      <td
                        className={cn(
                          tableStyles.td,
                          'sticky left-0 z-[1] whitespace-nowrap bg-card shadow-[1px_0_0_0_var(--border)]'
                        )}
                      >
                        <Link
                          href={`/players/${encodeURIComponent(player.playerId)}`}
                          className="text-sm font-medium text-foreground underline-offset-2 hover:underline"
                        >
                          {player.playerName}
                        </Link>
                      </td>
                      <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
                        <span className="text-sm text-muted-foreground">{player.team}</span>
                      </td>
                      <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
                        <span className="text-sm text-muted-foreground">{player.position}</span>
                      </td>
                      <td
                        className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}
                      >
                        <span className="text-sm font-medium text-foreground">{player.games}</span>
                      </td>
                      <td
                        className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}
                      >
                        <span className="text-sm font-bold text-foreground">
                          {Number.isFinite(effectiveOverall) ? effectiveOverall.toFixed(1) : '0.0'}
                        </span>
                      </td>

                      {categoryColumns.map(({ key: cat, label }) => {
                        const perGame = player.categories?.[cat]?.perGame ?? null;
                        const z = player.categories?.[cat]?.zScore ?? null;
                        const isPunted = puntedSet.has(cat);

                        if (perGame === null || z === null) {
                          // A stat the player never reported is missing, not zero.
                          return (
                            <td
                              key={cat}
                              className={cn(
                                tableStyles.td,
                                tableStyles.number,
                                'whitespace-nowrap px-2'
                              )}
                            >
                              <span className="text-xs text-muted-foreground" aria-hidden="true">
                                –
                              </span>
                              <span className="sr-only">{label} not reported</span>
                            </td>
                          );
                        }

                        const formattedValue =
                          displayMode === 'zScore'
                            ? formatZScore(z)
                            : formatStatValue(perGame, FANTASY_CATEGORIES[cat]);

                        if (isPunted) {
                          return (
                            <td
                              key={cat}
                              className={cn(
                                tableStyles.td,
                                tableStyles.number,
                                'whitespace-nowrap px-2'
                              )}
                            >
                              <div className="rounded bg-muted px-1 py-1 text-xs text-muted-foreground">
                                <div className="font-semibold line-through">{formattedValue}</div>
                                <span className="sr-only">Punted</span>
                              </div>
                            </td>
                          );
                        }

                        const tier = statTierFor(z);
                        return (
                          <td
                            key={cat}
                            className={cn(
                              tableStyles.td,
                              tableStyles.number,
                              'whitespace-nowrap px-2'
                            )}
                          >
                            <div className={`rounded px-1 py-1 text-xs ${tier.className}`}>
                              <div className="font-bold">{formattedValue}</div>
                              <div className="mt-0.5">
                                <tier.Icon aria-hidden="true" className="mx-auto size-3.5" />
                                <span className="sr-only"> {tier.label}</span>
                              </div>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

NineCategoryRankingsTable.displayName = 'NineCategoryRankingsTable';
export default NineCategoryRankingsTable;
