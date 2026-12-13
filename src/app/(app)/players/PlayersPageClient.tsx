'use client';

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { SearchClearButton } from '@/components/ui/SearchClearButton';
import { cn } from '@/lib/utils';

import {
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import { readPerGameValue } from '@/lib/players/readPerGameValue';
import type { Player, PlayerSeasonStatSource } from '@/types/players';

interface PlayersPageClientProps {
  players: Player[];
  /** Seasons with stored stats, latest first. */
  seasons: number[];
  /** The season the stats are from; null before any season is filled. */
  season: number | null;
}

type SortKey = 'name' | 'games' | FantasyCategoryKey;
type SortDir = 'asc' | 'desc';

const PAGE_SIZE = 50;

const CATEGORY_COLUMNS = REAL_DATA_NINE_CATEGORY_PRESET.map((key) => ({
  key,
  label: FANTASY_CATEGORIES[key].label,
  shortLabel: FANTASY_CATEGORIES[key].shortLabel ?? FANTASY_CATEGORIES[key].label,
}));

const VALID_SORT_KEYS = new Set<string>(['name', 'games', ...REAL_DATA_NINE_CATEGORY_PRESET]);

function parseSortKey(value: string | null): SortKey {
  if (value && VALID_SORT_KEYS.has(value)) {
    return value as SortKey;
  }
  return 'name';
}

function parseSortDir(value: string | null, sortKey: SortKey): SortDir {
  if (value === 'asc' || value === 'desc') return value;
  return sortKey === 'name' ? 'asc' : 'desc';
}

function gamesPlayed(player: Player): number {
  const games = (player as Player & { games?: unknown }).games;
  return typeof games === 'number' && games > 0 ? games : 0;
}

/** The season source the stats came from; older records without one are season totals. */
function seasonSource(player: Player): PlayerSeasonStatSource {
  const recorded = player.statsSeason
    ? player.statsBySeason?.[String(player.statsSeason)]
    : undefined;
  if (recorded) return recorded;
  const stats = player.stats ?? {};
  return {
    games: gamesPlayed(player),
    dataThrough: null,
    stats,
    basisByStat: Object.fromEntries(Object.keys(stats).map((key) => [key, 'TOTAL' as const])),
  };
}

function perGame(player: Player, key: FantasyCategoryKey): number | null {
  return readPerGameValue(seasonSource(player), key);
}

function sortValue(player: Player, key: SortKey): string | number | null {
  if (key === 'name') return player.name;
  if (key === 'games') return gamesPlayed(player) || null;
  return perGame(player, key);
}

function formatAverage(value: number | null): string {
  if (value === null) return '–';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export default function PlayersPageClient({ players, seasons, season }: PlayersPageClientProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchParams = useSearchParams();
  const initialQuery = searchParams?.get('q') ?? '';
  const initialTeamFilter = searchParams?.get('club') || 'ALL';
  const initialSortKey = parseSortKey(searchParams?.get('sort') ?? null);
  const initialSortDir = parseSortDir(searchParams?.get('dir') ?? null, initialSortKey);

  const [query, setQuery] = useState(initialQuery);
  const [teamFilter, setTeamFilter] = useState(initialTeamFilter);
  const [sortKey, setSortKey] = useState<SortKey>(initialSortKey);
  const [sortDir, setSortDir] = useState<SortDir>(initialSortDir);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const buildPlayersUrl = useCallback(
    (next: {
      q?: string;
      club?: string;
      sort?: SortKey;
      dir?: SortDir;
      seasonValue?: string | number | null;
    }) => {
      const params = new URLSearchParams();
      const effectiveSeason =
        next.seasonValue !== undefined ? next.seasonValue : searchParams?.get('season');
      if (effectiveSeason !== null && effectiveSeason !== undefined && String(effectiveSeason)) {
        params.set('season', String(effectiveSeason));
      }
      const nextQ = (next.q ?? query).trim();
      const nextClub = next.club ?? teamFilter;
      const nextSort = next.sort ?? sortKey;
      const nextDir = next.dir ?? sortDir;
      if (nextQ) params.set('q', nextQ);
      if (nextClub && nextClub !== 'ALL') params.set('club', nextClub);
      if (nextSort !== 'name' || nextDir !== 'asc') {
        params.set('sort', nextSort);
        params.set('dir', nextDir);
      }
      const qs = params.toString();
      return qs ? `/players?${qs}` : '/players';
    },
    [query, searchParams, sortDir, sortKey, teamFilter]
  );

  const syncUrl = useCallback(
    (next: { q?: string; club?: string; sort?: SortKey; dir?: SortDir }) => {
      router.replace?.(buildPlayersUrl(next), { scroll: false });
    },
    [buildPlayersUrl, router]
  );

  const teams = useMemo(
    () =>
      Array.from(
        new Set(
          players.map((player) => player.team?.trim()).filter((team): team is string => !!team)
        )
      ).sort(),
    [players]
  );

  const visiblePlayers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const direction = sortDir === 'asc' ? 1 : -1;

    return players
      .filter(
        (player) =>
          (teamFilter === 'ALL' || player.team === teamFilter) &&
          (normalizedQuery.length === 0 ||
            player.name.toLowerCase().includes(normalizedQuery) ||
            player.team?.toLowerCase().includes(normalizedQuery))
      )
      .sort((a, b) => {
        const aValue = sortValue(a, sortKey);
        const bValue = sortValue(b, sortKey);
        if (aValue === null && bValue === null) return a.name.localeCompare(b.name);
        if (aValue === null) return 1;
        if (bValue === null) return -1;
        if (typeof aValue === 'number' && typeof bValue === 'number') {
          return (aValue - bValue) * direction || a.name.localeCompare(b.name);
        }
        return String(aValue).localeCompare(String(bValue)) * direction;
      });
  }, [players, teamFilter, query, sortDir, sortKey]);

  const shownPlayers = visiblePlayers.slice(0, visibleCount);
  const nextPageCount = Math.min(PAGE_SIZE, visiblePlayers.length - shownPlayers.length);

  const sortBy = (key: SortKey) => {
    const nextDir: SortDir =
      key === sortKey ? (sortDir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc';
    setSortKey(key);
    setSortDir(nextDir);
    setVisibleCount(PAGE_SIZE);
    syncUrl({ sort: key, dir: nextDir });
  };

  const ariaSort = (key: SortKey) =>
    key === sortKey ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';

  const sortButton = (key: SortKey, label: string, content: ReactNode) => (
    <button
      type="button"
      onClick={() => sortBy(key)}
      className="inline-flex min-h-11 items-center gap-1 font-semibold hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* The full name labels the column; aria-sort on the header carries the order. */}
      <span aria-hidden="true">{content}</span>
      <span className="sr-only">{label}</span>
      {key === sortKey ? <span aria-hidden="true">{sortDir === 'asc' ? '▲' : '▼'}</span> : null}
    </button>
  );

  return (
    <div className="mx-auto flex w-full max-w-[var(--app-shell-max-width)] flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-semibold text-foreground">Players</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Per-game averages in the default scoring categories
          {season ? `, ${season} season` : ''}. Select a column to rank players by it.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px_140px]">
        <label className="relative block">
          <span className="sr-only">Search players</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            ref={searchInputRef}
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(event) => {
              const nextQuery = event.target.value;
              setQuery(nextQuery);
              setVisibleCount(PAGE_SIZE);
              syncUrl({ q: nextQuery });
            }}
            placeholder="Search player or club"
            className={`h-11 w-full rounded-md border border-input bg-background pl-10 ${query ? 'pr-11' : 'pr-3'} text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:appearance-none`}
          />
          {query ? (
            <SearchClearButton
              onClear={() => {
                setQuery('');
                setVisibleCount(PAGE_SIZE);
                searchInputRef.current?.focus();
              }}
            />
          ) : null}
        </label>
        <label className="block">
          <span className="sr-only">Filter by club</span>
          <select
            value={teamFilter}
            onChange={(event) => {
              const nextClub = event.target.value;
              setTeamFilter(nextClub);
              setVisibleCount(PAGE_SIZE);
              syncUrl({ club: nextClub });
            }}
            className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="ALL">All clubs</option>
            {teams.map((team) => (
              <option key={team} value={team}>
                {team}
              </option>
            ))}
          </select>
        </label>
        {seasons.length > 0 ? (
          <label className="block">
            <span className="sr-only">Stats season</span>
            <select
              value={season ?? seasons[0]}
              onChange={(event) =>
                router.push(buildPlayersUrl({ seasonValue: event.target.value }))
              }
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {seasons.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {/* Stays mounted so a search that empties the list is announced too. */}
      <p className="text-sm font-medium text-muted-foreground" aria-live="polite">
        {shownPlayers.length > 0
          ? `Showing ${shownPlayers.length} of ${visiblePlayers.length} ${
              visiblePlayers.length === 1 ? 'player' : 'players'
            }`
          : 'Showing 0 players'}
      </p>

      {shownPlayers.length > 0 ? (
        <>
          <div className={cn(tableStyles.frame, 'relative bg-background')}>
            <table className={cn(tableStyles.table, 'min-w-[760px] tabular-nums')}>
              <caption className="sr-only">
                Players with per-game averages in each scoring category
              </caption>
              <thead>
                <tr className={cn(tableStyles.headRow, 'bg-muted')}>
                  <th
                    scope="col"
                    aria-sort={ariaSort('name')}
                    className={cn(
                      tableStyles.th,
                      'sticky left-0 z-10 bg-muted px-3 py-0 align-middle'
                    )}
                  >
                    {sortButton('name', 'Player', 'Player')}
                  </th>
                  <th
                    scope="col"
                    aria-sort={ariaSort('games')}
                    className={cn(tableStyles.th, tableStyles.number, 'px-2 py-0 align-middle')}
                  >
                    {sortButton('games', 'Games played', <abbr title="Games played">GP</abbr>)}
                  </th>
                  {CATEGORY_COLUMNS.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={ariaSort(column.key)}
                      className={cn(tableStyles.th, tableStyles.number, 'px-2 py-0 align-middle')}
                    >
                      {sortButton(
                        column.key,
                        column.label,
                        <abbr title={column.label} className="no-underline">
                          {column.shortLabel}
                        </abbr>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownPlayers.map((player) => (
                  <tr key={player.id} className={tableStyles.row}>
                    <th
                      scope="row"
                      className={cn(
                        tableStyles.td,
                        'sticky left-0 z-10 bg-background px-3 py-2 font-normal'
                      )}
                    >
                      <Link
                        href={`/players/${player.id}`}
                        className="font-semibold text-foreground underline decoration-transparent underline-offset-4 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {player.name}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {[player.team, player.position].filter(Boolean).join(' · ') || 'No club'}
                      </span>
                    </th>
                    <td
                      className={cn(
                        tableStyles.td,
                        tableStyles.number,
                        'px-2 py-2 text-muted-foreground'
                      )}
                    >
                      {gamesPlayed(player) || '–'}
                    </td>
                    {CATEGORY_COLUMNS.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          tableStyles.td,
                          tableStyles.number,
                          'px-2 py-2 text-foreground',
                          column.key === sortKey && 'font-semibold'
                        )}
                      >
                        {formatAverage(perGame(player, column.key))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {CATEGORY_COLUMNS.map((column) => (
              <li key={column.key}>
                <span className="font-semibold text-foreground">{column.shortLabel}</span>{' '}
                {column.label}
              </li>
            ))}
          </ul>
          {nextPageCount > 0 ? (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className={buttonStyles({ className: 'mx-auto' })}
            >
              Show {nextPageCount} more {nextPageCount === 1 ? 'player' : 'players'}
            </button>
          ) : null}
        </>
      ) : (
        <EmptyState
          title="No players match those filters"
          headingLevel={2}
          message="Clear the search field or choose all clubs to see every player."
          className="border border-border bg-card"
        />
      )}
    </div>
  );
}
