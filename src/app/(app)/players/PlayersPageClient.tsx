'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
  focusInset,
  tableStyles,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { Player } from '@/types/players';

import {
  filterAndSortPlayers,
  formatPlayerAverage,
  getPlayerGamesPlayed,
  getPlayerPerGame,
  parsePlayersSortDir,
  parsePlayersSortKey,
  PLAYER_POSITION_OPTIONS,
  PLAYERS_CATEGORY_COLUMNS,
  PLAYERS_PAGE_SIZE,
  type PlayersSortDir,
  type PlayersSortKey,
} from './playersPageHelpers';

interface PlayersPageClientProps {
  players: Player[];
  /** Seasons with stored stats, latest first. */
  seasons: number[];
  /** The season the stats are from; null before any season is filled. */
  season: number | null;
}

export default function PlayersPageClient({ players, seasons, season }: PlayersPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams?.get('q') ?? '';
  const initialTeamFilter = searchParams?.get('club') || 'ALL';
  const initialPositionFilter = searchParams?.get('pos') || 'ALL';
  const initialSortKey = parsePlayersSortKey(searchParams?.get('sort') ?? null);
  const initialSortDir = parsePlayersSortDir(searchParams?.get('dir') ?? null, initialSortKey);

  const [query, setQuery] = useState(initialQuery);
  const [teamFilter, setTeamFilter] = useState(initialTeamFilter);
  const [positionFilter, setPositionFilter] = useState(initialPositionFilter);
  const [sortKey, setSortKey] = useState<PlayersSortKey>(initialSortKey);
  const [sortDir, setSortDir] = useState<PlayersSortDir>(initialSortDir);
  const [visibleCount, setVisibleCount] = useState(PLAYERS_PAGE_SIZE);

  const buildPlayersUrl = useCallback(
    (next: {
      q?: string;
      club?: string;
      pos?: string;
      sort?: PlayersSortKey;
      dir?: PlayersSortDir;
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
      const nextPos = next.pos ?? positionFilter;
      const nextSort = next.sort ?? sortKey;
      const nextDir = next.dir ?? sortDir;
      if (nextQ) params.set('q', nextQ);
      if (nextClub && nextClub !== 'ALL') params.set('club', nextClub);
      if (nextPos && nextPos !== 'ALL') params.set('pos', nextPos);
      if (nextSort !== 'name' || nextDir !== 'asc') {
        params.set('sort', nextSort);
        params.set('dir', nextDir);
      }
      const qs = params.toString();
      return qs ? `/players?${qs}` : '/players';
    },
    [positionFilter, query, searchParams, sortDir, sortKey, teamFilter]
  );

  const syncUrl = useCallback(
    (next: {
      q?: string;
      club?: string;
      pos?: string;
      sort?: PlayersSortKey;
      dir?: PlayersSortDir;
    }) => {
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

  const visiblePlayers = useMemo(
    () => filterAndSortPlayers(players, { query, teamFilter, positionFilter, sortKey, sortDir }),
    [players, positionFilter, teamFilter, query, sortDir, sortKey]
  );

  const shownPlayers = visiblePlayers.slice(0, visibleCount);
  const nextPageCount = Math.min(PLAYERS_PAGE_SIZE, visiblePlayers.length - shownPlayers.length);

  const sortBy = (key: PlayersSortKey) => {
    const nextDir: PlayersSortDir =
      key === sortKey ? (sortDir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc';
    setSortKey(key);
    setSortDir(nextDir);
    setVisibleCount(PLAYERS_PAGE_SIZE);
    syncUrl({ sort: key, dir: nextDir });
  };

  const ariaSort = (key: PlayersSortKey) =>
    key === sortKey ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined;

  const sortButton = (key: PlayersSortKey, label: string, content: ReactNode) => (
    <button
      type="button"
      onClick={() => sortBy(key)}
      // The header row is the top of the table's scroll frame, so the ring sits inside the button;
      // -mx-2 px-2 gives it room beside the label without moving the label.
      className={`-mx-2 inline-flex min-h-11 items-center gap-1 px-2 font-semibold hover:text-foreground ${focusInset}`}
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

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_150px_140px] sm:items-end">
        <label className={fieldLabelStyles}>
          <span>Search players</span>
          <span className="relative block">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(event) => {
                const nextQuery = event.target.value;
                setQuery(nextQuery);
                setVisibleCount(PLAYERS_PAGE_SIZE);
                syncUrl({ q: nextQuery });
              }}
              placeholder="Search player or club"
              className={cn(fieldStyles(), 'pl-10')}
            />
          </span>
        </label>
        <label className={fieldLabelStyles}>
          <span>Filter by club</span>
          <select
            value={teamFilter}
            onChange={(event) => {
              const nextClub = event.target.value;
              setTeamFilter(nextClub);
              setVisibleCount(PLAYERS_PAGE_SIZE);
              syncUrl({ club: nextClub });
            }}
            className={fieldStyles()}
          >
            <option value="ALL">All clubs</option>
            {teams.map((team) => (
              <option key={team} value={team}>
                {team}
              </option>
            ))}
          </select>
        </label>
        <label className={fieldLabelStyles}>
          <span>Filter by position</span>
          <select
            value={positionFilter}
            onChange={(event) => {
              const nextPos = event.target.value;
              setPositionFilter(nextPos);
              setVisibleCount(PLAYERS_PAGE_SIZE);
              syncUrl({ pos: nextPos });
            }}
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
        {seasons.length > 0 ? (
          <label className={fieldLabelStyles}>
            <span>Stats season</span>
            <select
              value={season ?? seasons[0]}
              onChange={(event) =>
                router.push(buildPlayersUrl({ seasonValue: event.target.value }))
              }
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
                      'sticky left-0 z-20 bg-muted px-3 py-0 align-middle shadow-[1px_0_0_0_var(--border)]'
                    )}
                  >
                    {sortButton('name', 'Player', 'Player')}
                  </th>
                  <th
                    scope="col"
                    aria-sort={ariaSort('games')}
                    className={cn(tableStyles.th, tableStyles.number, 'px-2 py-0 align-middle')}
                  >
                    {sortButton('games', 'GP, Games played', <abbr title="Games played">GP</abbr>)}
                  </th>
                  {PLAYERS_CATEGORY_COLUMNS.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={ariaSort(column.key)}
                      className={cn(tableStyles.th, tableStyles.number, 'px-2 py-0 align-middle')}
                    >
                      {sortButton(
                        column.key,
                        `${column.shortLabel}, ${column.label}`,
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
                        'sticky left-0 z-[1] bg-background px-3 py-2 font-normal shadow-[1px_0_0_0_var(--border)]'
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
                      {getPlayerGamesPlayed(player) || '–'}
                    </td>
                    {PLAYERS_CATEGORY_COLUMNS.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          tableStyles.td,
                          tableStyles.number,
                          'px-2 py-2 text-foreground'
                        )}
                      >
                        {formatPlayerAverage(getPlayerPerGame(player, column.key))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {PLAYERS_CATEGORY_COLUMNS.map((column) => (
              <li key={column.key}>
                <span className="font-semibold text-foreground">{column.shortLabel}</span>{' '}
                {column.label}
              </li>
            ))}
          </ul>
          {nextPageCount > 0 ? (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PLAYERS_PAGE_SIZE)}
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
