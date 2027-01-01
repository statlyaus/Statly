'use client';

import React, {
  startTransition,
  useEffect,
  useId,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { flushSync } from 'react-dom';

import { categoryOptionLabel, ReverseOrderChip } from '@/components/players/PhoneFilters';
import {
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  focusInset,
  tableStyles,
} from '@/components/ui/controlStyles';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { EmptyState } from '@/components/ui/EmptyState';
import { PLAYER_POSITION_OPTIONS } from '@/lib/players/nineCategoryTable';
import { cn } from '@/lib/utils';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import {
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

import {
  activePunts,
  buildRankingsHref,
  computeWorkbenchRows,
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
import { RankingsKey } from './RankingsKey';
import { RankingsLeaders } from './RankingsLeaders';
import { RankingsTableRow, rankingsPhoneLayout, statText } from './RankingsTableRow';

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
  /** The page's title and what it ranks by. */
  intro?: ReactNode;
  /** An outage message, above the table. */
  notice?: ReactNode;
}

const POSITION_NAMES: Record<(typeof PLAYER_POSITION_OPTIONS)[number], string> = {
  DEF: 'Defenders',
  MID: 'Midfielders',
  RUC: 'Rucks',
  FWD: 'Forwards',
};

/** Players drawn at first, and added each time the reader nears the end. */
const RANKINGS_PAGE_SIZE = 50;

/**
 * How many players each list had reached. Going back to the page brings back the same list, and it
 * must be as long as it was for the browser to return the reader to their place.
 */
const reachedCounts = new WeakMap<PlayerCategoryRanking[], number>();

/** The page's column, shared by the band and the panel under it. */
const pageEdge = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8';

const RANK_SORT = { key: 'rank', dir: 'asc' } as const;

/** True while the browser prepares a print, so the paper gets the rows the screen leaves out. */
function useIsPrinting(): boolean {
  const [isPrinting, setIsPrinting] = useState(false);
  useEffect(() => {
    // The browser takes its copy as soon as `beforeprint` returns, so the rows must be there by then.
    const start = () => flushSync(() => setIsPrinting(true));
    const end = () => setIsPrinting(false);
    window.addEventListener('beforeprint', start);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', start);
      window.removeEventListener('afterprint', end);
    };
  }, []);
  return isPrinting;
}

function NineCategoryRankingsTable({
  players,
  seasons = [],
  season = null,
  period = 'season',
  categories = REAL_DATA_NINE_CATEGORY_PRESET,
  categoryDirections,
  leagueOptions = [],
  selectedLeagueId = null,
  intro = null,
  notice = null,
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

  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const [keyOpen, setKeyOpen] = useState(false);
  const keyId = useId();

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

  // Belongs to one set of results, so a new search, filter, sort or season starts at the first page.
  const [expanded, setExpanded] = useState(() => ({
    rows: filteredRows,
    count: reachedCounts.get(players) ?? RANKINGS_PAGE_SIZE,
  }));
  const shownCount = expanded.rows === filteredRows ? expanded.count : RANKINGS_PAGE_SIZE;
  const isPrinting = useIsPrinting();
  const shownRows = isPrinting ? filteredRows : filteredRows.slice(0, shownCount);
  useEffect(() => {
    reachedCounts.set(players, shownCount);
  }, [players, shownCount]);

  const hasMore = shownRows.length < filteredRows.length;
  const nearEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nearEnd = nearEndRef.current;
    if (!nearEnd) return;
    // Watching again after each batch reports at once if the reader is still near the end.
    const observer = new IntersectionObserver((entries) => {
      // A busy browser reports several at once, oldest first.
      if (!entries.at(-1)?.isIntersecting) return;
      startTransition(() =>
        setExpanded({ rows: filteredRows, count: shownCount + RANKINGS_PAGE_SIZE })
      );
    });
    observer.observe(nearEnd);
    return () => observer.disconnect();
  }, [filteredRows, hasMore, shownCount]);

  const firstDir = (key: RankingsSortKey): RankingsSortDir =>
    key === 'rank' || key === 'playerName' ? 'asc' : 'desc';

  const sortBy = (key: RankingsSortKey) => {
    const reversedDir = sortDir === 'asc' ? 'desc' : 'asc';
    setSort({ key, dir: key === sortKey ? reversedDir : firstDir(key) });
  };

  // What the Filters button says is set while the choices are out of sight.
  const filtersSet = [
    minGames > 0,
    dppOnly,
    puntedSet.size > 0,
    view.period !== 'season',
    seasons.length > 0 && view.season !== null && view.season !== seasons[0],
    view.leagueId !== null,
  ].filter(Boolean).length;

  const ariaSort = (key: RankingsSortKey) =>
    key === sortKey ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined;

  const sortButton = (key: RankingsSortKey, label: string, content: ReactNode, tight = false) => (
    <button
      type="button"
      onClick={() => sortBy(key)}
      aria-label={label}
      className={cn(
        'inline-flex min-h-11 items-center gap-1 whitespace-nowrap font-semibold hover:text-foreground',
        tight ? 'w-full justify-end px-1.5' : '-mx-2 px-2',
        tight && !isPrinting && 'max-md:min-h-[44px] max-md:px-0.5',
        key === sortKey && 'text-foreground',
        focusInset
      )}
    >
      <span
        aria-hidden="true"
        className={cn(key === sortKey && 'underline decoration-2 underline-offset-[6px]')}
      >
        {content}
      </span>
      {/* A stat's heading has no room for an arrow on a phone: Reverse order says it there. */}
      {key === sortKey ? (
        <span aria-hidden="true" className={cn(tight && !isPrinting && 'max-md:hidden')}>
          {sortDir === 'asc' ? '▲' : '▼'}
        </span>
      ) : null}
    </button>
  );

  // The search is left out: it looks for one player, and the band should hold still while you type.
  const statInView = sortKey in FANTASY_CATEGORIES ? (sortKey as FantasyCategoryKey) : null;
  const leaders = useMemo(
    () =>
      computeWorkbenchRows({
        players,
        categories,
        puntedCategories,
        positionFilter,
        dppOnly,
        minGames,
        query: '',
        sortKey: statInView ?? 'rank',
        sortDir: statInView ? 'desc' : 'asc',
      })
        .filter(
          ({ player }) =>
            !statInView ||
            (player.categories[statInView]?.perGame != null &&
              player.categories[statInView].zScore !== null)
        )
        .slice(0, 3),
    [categories, dppOnly, minGames, players, positionFilter, puntedCategories, statInView]
  );
  const leaderValue = (row: (typeof leaders)[number]): string => {
    if (!statInView) return row.effectiveOverall.toFixed(1);
    const stat = row.player.categories[statInView];
    if (stat?.perGame == null || stat.zScore === null) return '';
    return displayMode === 'zScore'
      ? formatZScore(stat.zScore)
      : statText(statInView, stat.perGame);
  };
  const positionName = PLAYER_POSITION_OPTIONS.find((option) => option === positionFilter);
  const leadersTitle = `Top three ${positionName ? POSITION_NAMES[positionName].toLowerCase() : 'players'} by ${
    statInView
      ? `${categoryDirections?.[statInView] === 'LOW_WINS' ? 'fewest ' : ''}${categoryOptionLabel(statInView).toLowerCase()}`
      : 'total Z'
  }`;
  // Paper has no tabs or Filters panel, so it names what they were set to.
  const printedFilters = [
    positionName && POSITION_NAMES[positionName],
    minGames > 0 && `${minGames}+ games`,
    dppOnly && 'Dual position only',
    query.trim() && `Search: ${query.trim()}`,
  ].filter(Boolean);

  const fitsPage = categories.length <= 9;
  // Past ten the phone's line would run out of room, so the stats take two even lines.
  const statsPerLine =
    categories.length > 10 ? Math.ceil(categories.length / 2) : categories.length;

  const navigateWith = (change: Partial<typeof view>) => {
    const next = { ...view, ...change };
    startNavigation(() => {
      setView(next);
      router.push(buildRankingsHref(next), { scroll: false });
    });
  };

  return (
    <>
      <div className="ground-cobalt">
        <div
          className={cn(
            pageEdge,
            'grid gap-5 py-5 md:gap-6 md:py-8 xl:grid-cols-[20rem_minmax(0,1fr)] xl:items-end xl:gap-12'
          )}
        >
          {intro}
          {leaders.length > 0 ? (
            <RankingsLeaders
              title={leadersTitle}
              leaders={leaders.map((row) => ({ row, value: leaderValue(row) }))}
            />
          ) : null}
        </div>
      </div>

      <div className={cn(pageEdge, 'py-6 max-md:px-0 max-md:py-0')}>
        <div className="border-border bg-card md:border print:border-0">
          {notice}
          <div className="flex flex-wrap items-end justify-between gap-x-6 px-4 max-lg:pt-4 md:px-6 print:hidden">
            <div
              role="group"
              aria-label="Position"
              className="flex flex-wrap max-lg:order-last max-lg:w-full max-md:justify-between md:gap-x-6"
            >
              {(['ALL', ...PLAYER_POSITION_OPTIONS] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={positionFilter === option}
                  onClick={() => setPositionFilter(option)}
                  className={cn(
                    'min-h-14 min-w-11 border-b-[3px] font-display text-sm font-bold transition max-[359px]:text-xs',
                    positionFilter === option
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                    focusInset
                  )}
                >
                  {option === 'ALL' ? 'All' : POSITION_NAMES[option]}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 max-lg:w-full lg:self-center">
              <label className="min-w-0 flex-1 lg:w-64 lg:flex-none">
                <span className="sr-only">Search rankings</span>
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
                    className={cn(fieldStyles(), 'pl-10 max-md:pr-1')}
                  />
                </span>
              </label>
              <button
                type="button"
                aria-expanded={filtersOpen}
                aria-controls={filtersId}
                onClick={() => setFiltersOpen((open) => !open)}
                className={cn(buttonStyles(), 'gap-1 px-3')}
              >
                <DisclosureChevron open={filtersOpen} />
                Filters{filtersSet > 0 ? ` (${filtersSet})` : ''}
              </button>
            </div>
          </div>

          <div
            id={filtersId}
            className={cn(
              'grid gap-5 border-t border-border bg-muted p-4 md:px-6 md:py-5 print:hidden',
              !filtersOpen && 'hidden'
            )}
          >
            <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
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
                  onChange={(event) =>
                    navigateWith({ period: event.target.value as RankingsWindow })
                  }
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
                <label
                  className={cn(
                    fieldLabelStyles,
                    leagueOptions.length === 0 && 'max-md:col-span-2'
                  )}
                >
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
              <div className="col-span-2 flex flex-wrap items-end gap-3 md:hidden">
                <label className={cn(fieldLabelStyles, 'min-w-32 flex-1')}>
                  <span>Sort by</span>
                  <select
                    value={sortKey}
                    onChange={(event) => sortBy(event.target.value as RankingsSortKey)}
                    className={fieldStyles()}
                  >
                    <option value="rank">Rank</option>
                    <option value="playerName">Name</option>
                    <option value="games">Games played</option>
                    <option value="overall">Total Z</option>
                    {categories.map((key) => (
                      <option key={key} value={key}>
                        {categoryOptionLabel(key)}
                      </option>
                    ))}
                  </select>
                </label>
                <ReverseOrderChip
                  reversed={sortDir !== firstDir(sortKey)}
                  onToggle={() => sortBy(sortKey)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <fieldset className="flex flex-wrap items-center gap-2 border-0 p-0">
                <div className="flex flex-wrap items-center gap-2 max-md:w-full">
                  <legend className="text-sm font-medium text-foreground">Leave out (punt)</legend>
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
                          setPuntedCategories((current) =>
                            togglePuntedCategory(current, key, categories)
                          )
                        }
                        className={cn(
                          chipStyles({ picked: isPunted }),
                          isLastActive &&
                            'cursor-not-allowed border-dashed border-muted-foreground text-muted-foreground'
                        )}
                      >
                        <abbr
                          title={label}
                          className={cn('no-underline', isPunted && 'line-through')}
                        >
                          {shortLabel}
                        </abbr>
                      </button>
                    );
                  })}
                </div>
                {puntedSet.size > 0 ? (
                  <button
                    type="button"
                    onClick={() => setPuntedCategories([])}
                    className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                  >
                    Reset punts
                  </button>
                ) : null}
              </fieldset>
              <button
                type="button"
                aria-pressed={dppOnly}
                onClick={() => setDppOnly((current) => !current)}
                className={chipStyles({ picked: dppOnly, tone: 'ink' })}
              >
                Dual position only
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3 md:px-6">
            <p
              className="mr-auto text-sm font-medium text-muted-foreground max-md:w-full"
              aria-live="polite"
            >
              {isLoading ? (
                'Loading rankings…'
              ) : (
                <>
                  Showing {filteredRows.length} of {players.length}{' '}
                  {players.length === 1 ? 'player' : 'players'}
                  {puntedSet.size > 0
                    ? ` (${activeCategoryCount} of ${categories.length} categories active)`
                    : ''}
                  {printedFilters.length > 0 ? (
                    <span className="hidden print:inline">. {printedFilters.join(', ')}</span>
                  ) : null}
                </>
              )}
            </p>
            <div
              className="flex items-center gap-2 max-md:mr-auto print:hidden"
              role="group"
              aria-label="Numbers in the table"
            >
              {(
                [
                  ['perGame', 'Averages'],
                  ['zScore', 'Z-scores'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={displayMode === mode}
                  onClick={() => setDisplayMode(mode)}
                  className={chipStyles({ picked: displayMode === mode, tone: 'ink' })}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-expanded={keyOpen}
              aria-controls={keyId}
              onClick={() => setKeyOpen((open) => !open)}
              className={cn(buttonStyles(), 'gap-1 px-3 print:hidden')}
            >
              <DisclosureChevron open={keyOpen} />
              Key
            </button>
          </div>
          <div id={keyId}>
            {keyOpen || isPrinting ? (
              <RankingsKey
                categoryColumns={categoryColumns}
                puntedSet={puntedSet}
                example={filteredRows[0]}
              />
            ) : null}
          </div>
          {filteredRows.length === 0 ? (
            <EmptyState
              title={players.length === 0 ? 'No rankings available yet' : 'No matching players'}
              headingLevel={2}
              message={
                players.length === 0
                  ? 'Season stats have not been recorded for this season yet.'
                  : 'Try clearing your search or changing the filters.'
              }
            />
          ) : (
            <div
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- From md to lg, and in leagues with many categories, it scrolls and needs a keyboard target.
              tabIndex={0}
              role="region"
              aria-label="Category player rankings"
              className={cn(
                'md:overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring print:overflow-visible',
                // The page scrolls where the columns fit, so the headings stay under the site header. A
                // league with more categories than that scrolls in its own frame.
                fitsPage
                  ? 'lg:overflow-visible'
                  : 'lg:max-h-[80vh] lg:overflow-auto print:max-h-none'
              )}
            >
              <div className="relative w-max min-w-full max-md:w-full print:w-auto">
                <table
                  aria-busy={isLoading}
                  aria-rowcount={filteredRows.length + 1}
                  style={{ '--stats-per-line': statsPerLine } as CSSProperties}
                  className={cn(tableStyles.table, 'min-w-full', !isPrinting && 'max-md:block')}
                >
                  <caption className="sr-only">Category player rankings table</caption>
                  <thead
                    className={cn(
                      'sticky top-0 z-10 border-b-[1.5px] border-foreground bg-muted print:static',
                      fitsPage && 'lg:top-16',
                      !isPrinting && 'max-md:top-16 max-md:block'
                    )}
                  >
                    <tr className={cn(!isPrinting && 'max-md:flex max-md:flex-wrap max-md:px-3')}>
                      {(
                        [
                          ['rank', 'Rank'],
                          ['playerName', 'Player'],
                          ['games', 'Games'],
                          ['overall', 'Total Z'],
                        ] as const
                      ).map(([key, label]) => (
                        <th
                          key={key}
                          scope="col"
                          aria-sort={ariaSort(key)}
                          className={cn(
                            tableStyles.th,
                            'bg-muted px-3 py-0 align-middle md:max-lg:px-2',
                            key === 'rank' && 'lg:pl-6',
                            key === 'playerName' ? 'sticky left-0 z-20' : tableStyles.number,
                            !isPrinting && rankingsPhoneLayout.hidden
                          )}
                        >
                          {sortButton(key, label, label)}
                        </th>
                      ))}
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
                              'bg-muted px-1 py-0 align-middle lg:last:pr-4.5',
                              !isPrinting && rankingsPhoneLayout.stat
                            )}
                          >
                            {sortButton(
                              key,
                              `${shortLabel}, ${label}${isPunted ? ', punted' : ''}`,
                              <abbr
                                title={isLowWins ? `${label} (lower is better)` : label}
                                className={cn('no-underline', isPunted && 'line-through')}
                              >
                                {shortLabel}
                              </abbr>,
                              true
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody className={cn('bg-card', !isPrinting && 'max-md:block')}>
                    {shownRows.map((row) => (
                      <RankingsTableRow
                        key={row.player.playerId}
                        player={row.player}
                        effectiveRank={row.effectiveRank}
                        effectiveOverall={row.effectiveOverall}
                        rankDelta={row.rankDelta}
                        categoryColumns={categoryColumns}
                        puntedSet={puntedSet}
                        displayMode={displayMode}
                        isPrinting={isPrinting}
                      />
                    ))}
                  </tbody>
                </table>
                {/* Covers the last screen and a half, so more players load before the end is reached. */}
                {hasMore ? (
                  <div
                    ref={nearEndRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[150vh]"
                  />
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

NineCategoryRankingsTable.displayName = 'NineCategoryRankingsTable';
export default NineCategoryRankingsTable;
