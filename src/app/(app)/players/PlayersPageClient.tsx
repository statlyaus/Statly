'use client';

import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import {
  categoryOptionLabel,
  PhoneFiltersButton,
  ReverseOrderChip,
} from '@/components/players/PhoneFilters';
import { CategoryLegend, LegendItem, phoneRow } from '@/components/players/phonePlayerRow';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
  focusInset,
  tableStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';
import { LeagueToolSwitcher } from '@/components/league/tools/LeagueToolSwitcher';
import { useIsPhone } from '@/hooks/useIsPhone';
import { cn } from '@/lib/utils';

import {
  filterAndSortPlayers,
  formatPlayerAverage,
  matchesOwnerFilter,
  parseOwnerFilter,
  parsePlayersSortDir,
  parsePlayersSortKey,
  PLAYER_POSITION_OPTIONS,
  PLAYERS_CATEGORY_COLUMNS,
  PLAYERS_PAGE_SIZE,
  PLAYERS_PHONE_PAGE_SIZE,
  unownedLabel,
  type OwnerFilter,
  type PlayersPageLeague,
  type PlayersPageRow,
  type PlayersSortDir,
  type PlayersSortKey,
} from './playersPageHelpers';

interface PlayersPageClientProps {
  players: PlayersPageRow[];
  /** Seasons with stored stats, latest first. */
  seasons: number[];
  /** The season the stats are from; null before any season is filled. */
  season: number | null;
  /** The words in the address the server answered. A search from the header changes them. */
  search?: string;
  /** Null when the viewer is signed out or has no league; 'failed' when who has whom is unknown. */
  league?: PlayersPageLeague | 'failed' | null;
}

/** What the list says about who has a player: a team's name, waivers, or nobody. */
function ownerLabel(playerId: string, league: PlayersPageLeague): string {
  const status = league.statuses[playerId];
  if (!status) return unownedLabel(league);
  if (status.kind === 'yours') return 'Your team';
  return status.kind === 'waivers' ? 'Waivers' : status.teamName;
}

function OwnerCell({ playerId, league }: { playerId: string; league: PlayersPageLeague }) {
  const label = ownerLabel(playerId, league);
  const status = league.statuses[playerId];
  if (status?.kind === 'owned') {
    return (
      <Link
        href={`/leagues/${encodeURIComponent(league.id)}/teams/${encodeURIComponent(status.memberId)}`}
        className={textLinkStyles}
      >
        {label}
      </Link>
    );
  }
  return (
    <span className={status?.kind === 'yours' ? 'font-semibold' : 'text-muted-foreground'}>
      {label}
    </span>
  );
}

export default function PlayersPageClient({
  players,
  seasons,
  season,
  search = '',
  league: loadedLeague = null,
}: PlayersPageClientProps) {
  const league = loadedLeague === 'failed' ? null : loadedLeague;
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams?.get('q') ?? '';
  const initialTeamFilter = searchParams?.get('club') || 'ALL';
  const initialPositionFilter = searchParams?.get('pos') || 'ALL';
  const initialSortKey = parsePlayersSortKey(searchParams?.get('sort') ?? null);
  const initialSortDir = parsePlayersSortDir(searchParams?.get('dir') ?? null, initialSortKey);

  const [query, setQuery] = useState(initialQuery);
  // Typing here changes the address without asking the server, so `search` only changes when a
  // link or the header's search opens this page again.
  const [answeredSearch, setAnsweredSearch] = useState(search);
  if (search !== answeredSearch) {
    setAnsweredSearch(search);
    setQuery(search);
  }
  const [teamFilter, setTeamFilter] = useState(initialTeamFilter);
  const [positionFilter, setPositionFilter] = useState(initialPositionFilter);
  const [ownerFilter, setOwnerFilter] = useState(() =>
    parseOwnerFilter(searchParams?.get('owner') ?? null)
  );
  const [sortKey, setSortKey] = useState<PlayersSortKey>(initialSortKey);
  const [sortDir, setSortDir] = useState<PlayersSortDir>(initialSortDir);
  const [extraPages, setExtraPages] = useState(0);
  const isPhone = useIsPhone();
  const pageSize = isPhone ? PLAYERS_PHONE_PAGE_SIZE : PLAYERS_PAGE_SIZE;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();

  const buildPlayersUrl = useCallback(
    (next: {
      q?: string;
      club?: string;
      pos?: string;
      sort?: PlayersSortKey;
      dir?: PlayersSortDir;
      seasonValue?: string | number | null;
      owner?: OwnerFilter;
      league?: string;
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
      const nextOwner = next.owner ?? ownerFilter;
      const nextLeague = next.league ?? searchParams?.get('league');
      const nextSort = next.sort ?? sortKey;
      const nextDir = next.dir ?? sortDir;
      if (nextQ) params.set('q', nextQ);
      if (nextClub && nextClub !== 'ALL') params.set('club', nextClub);
      if (nextPos && nextPos !== 'ALL') params.set('pos', nextPos);
      if (nextOwner !== 'ALL') params.set('owner', nextOwner);
      if (nextLeague) params.set('league', nextLeague);
      if (nextSort !== 'name' || nextDir !== 'asc') {
        params.set('sort', nextSort);
        params.set('dir', nextDir);
      }
      const qs = params.toString();
      return qs ? `/players?${qs}` : '/players';
    },
    [ownerFilter, positionFilter, query, searchParams, sortDir, sortKey, teamFilter]
  );

  const syncUrl = useCallback(
    (next: {
      q?: string;
      club?: string;
      pos?: string;
      sort?: PlayersSortKey;
      dir?: PlayersSortDir;
      owner?: OwnerFilter;
    }) => {
      // The server page reads only the season and the league, so a filter changes the address without asking it for
      // the whole player list again.
      window.history.replaceState(null, '', buildPlayersUrl(next));
    },
    [buildPlayersUrl]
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
    () =>
      filterAndSortPlayers(players, { query, teamFilter, positionFilter, sortKey, sortDir }).filter(
        (player) => !league || matchesOwnerFilter(league, player.id, ownerFilter)
      ),
    [league, ownerFilter, players, positionFilter, teamFilter, query, sortDir, sortKey]
  );

  const shownPlayers = visiblePlayers.slice(0, (extraPages + 1) * pageSize);
  const nextPageCount = Math.min(pageSize, visiblePlayers.length - shownPlayers.length);

  const firstDir: PlayersSortDir = sortKey === 'name' ? 'asc' : 'desc';
  const filtersSet = [
    teamFilter !== 'ALL',
    positionFilter !== 'ALL',
    league !== null && ownerFilter !== 'ALL',
    season !== null && season !== seasons[0],
    sortKey !== 'name' || sortDir !== 'asc',
  ].filter(Boolean).length;

  const sortBy = (key: PlayersSortKey) => {
    const nextDir: PlayersSortDir =
      key === sortKey ? (sortDir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc';
    setSortKey(key);
    setSortDir(nextDir);
    setExtraPages(0);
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
    <div className="mx-auto flex w-full max-w-[var(--app-shell-max-width)] flex-col gap-4 px-4 py-6 max-md:gap-3 max-md:py-4 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="heading-page text-foreground">Players</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Per-game averages in the default scoring categories
            {season ? `, ${season} season` : ''}.{' '}
            {league ? `Owners are the teams in ${league.name}. ` : ''}
            <span className="max-md:hidden">Select a column to rank players by it.</span>
          </p>
        </div>
        {league && league.options.length > 1 ? (
          <LeagueToolSwitcher
            path={buildPlayersUrl({ league: '' })}
            leagues={league.options}
            selectedLeagueId={league.id}
          />
        ) : null}
      </header>

      {loadedLeague === 'failed' ? (
        <p role="alert" className="text-sm text-muted-foreground">
          The teams in your league could not load, so this list does not show who has each player.
          Reload the page to try again.
        </p>
      ) : null}

      <div
        className={cn(
          'grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 max-md:gap-x-2',
          league
            ? 'md:grid-cols-4 lg:grid-cols-[minmax(0,1fr)_170px_150px_150px_130px]'
            : 'md:grid-cols-[minmax(0,1fr)_180px_150px_140px]'
        )}
      >
        <label className={cn(fieldLabelStyles, league && 'md:max-lg:col-span-4')}>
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
                setExtraPages(0);
                syncUrl({ q: nextQuery });
              }}
              placeholder={isPhone ? 'Player or club' : 'Search player or club'}
              className={cn(fieldStyles(), 'pl-10 max-md:pr-1')}
            />
          </span>
        </label>
        <PhoneFiltersButton
          open={filtersOpen}
          count={filtersSet}
          panelId={filtersId}
          onToggle={() => setFiltersOpen((open) => !open)}
        />
        <div
          id={filtersId}
          className={cn(
            'md:contents',
            filtersOpen
              ? 'max-md:col-span-2 max-md:grid max-md:grid-cols-2 max-md:items-end max-md:gap-3'
              : 'max-md:hidden'
          )}
        >
          <label className={cn(fieldLabelStyles, !league && 'max-md:col-span-2')}>
            <span>Filter by club</span>
            <select
              value={teamFilter}
              onChange={(event) => {
                const nextClub = event.target.value;
                setTeamFilter(nextClub);
                setExtraPages(0);
                syncUrl({ club: nextClub });
              }}
              className={cn(fieldStyles(), 'max-md:px-2')}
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
                setExtraPages(0);
                syncUrl({ pos: nextPos });
              }}
              className={cn(fieldStyles(), 'max-md:px-2')}
            >
              <option value="ALL">All positions</option>
              {PLAYER_POSITION_OPTIONS.map((position) => (
                <option key={position} value={position}>
                  {position}
                </option>
              ))}
            </select>
          </label>
          {league ? (
            <label className={fieldLabelStyles}>
              <span>Filter by owner</span>
              <select
                value={ownerFilter}
                onChange={(event) => {
                  const nextOwner = parseOwnerFilter(event.target.value);
                  setOwnerFilter(nextOwner);
                  setExtraPages(0);
                  syncUrl({ owner: nextOwner });
                }}
                className={cn(fieldStyles(), 'max-md:px-2')}
              >
                <option value="ALL">Anyone</option>
                <option value="free">{unownedLabel(league)}</option>
                <option value="waivers">Waivers</option>
                <option value="owned">Any team</option>
                <option value="yours">Your team</option>
              </select>
            </label>
          ) : null}
          {seasons.length > 0 ? (
            <label className={fieldLabelStyles}>
              <span>Stats season</span>
              <select
                value={season ?? seasons[0]}
                onChange={(event) =>
                  router.push(buildPlayersUrl({ seasonValue: event.target.value }))
                }
                className={cn(fieldStyles(), 'max-md:px-2')}
              >
                {seasons.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="col-span-2 flex items-end gap-3 md:hidden">
            <label className={cn(fieldLabelStyles, 'min-w-0 flex-1')}>
              <span>Sort by</span>
              <select
                value={sortKey}
                onChange={(event) => sortBy(event.target.value as PlayersSortKey)}
                className={cn(fieldStyles(), 'max-md:px-2')}
              >
                <option value="name">Name</option>
                <option value="games">Games played</option>
                {PLAYERS_CATEGORY_COLUMNS.map(({ key }) => (
                  <option key={key} value={key}>
                    {categoryOptionLabel(key)}
                  </option>
                ))}
              </select>
            </label>
            <ReverseOrderChip reversed={sortDir !== firstDir} onToggle={() => sortBy(sortKey)} />
          </div>
        </div>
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
            <table
              className={cn(
                tableStyles.table,
                'tabular-nums',
                league ? 'md:min-w-[900px]' : 'md:min-w-[760px]',
                phoneRow.table
              )}
            >
              <caption className="sr-only">
                Players with per-game averages in each scoring category
              </caption>
              <thead className={phoneRow.head}>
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
                  {league ? (
                    <th scope="col" className={cn(tableStyles.th, 'px-2 py-0 align-middle')}>
                      Owner
                    </th>
                  ) : null}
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
              <tbody className={phoneRow.body}>
                {shownPlayers.map((player) => (
                  <tr key={player.id} className={cn(tableStyles.row, phoneRow.row)}>
                    <th
                      scope="row"
                      className={cn(
                        tableStyles.td,
                        'sticky left-0 z-[1] bg-background px-3 py-2 font-normal shadow-[1px_0_0_0_var(--border)]',
                        phoneRow.player,
                        'max-md:pr-8'
                      )}
                    >
                      <Link
                        href={`/players/${player.id}`}
                        className="font-semibold text-foreground underline decoration-transparent underline-offset-4 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:text-base max-md:after:absolute max-md:after:inset-0"
                      >
                        {player.name}
                      </Link>
                      <span className="block text-xs text-muted-foreground max-md:hidden">
                        {[player.team, player.position].filter(Boolean).join(' · ') || 'No club'}
                      </span>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground md:hidden">
                        {player.position}
                        {player.team ? <ClubSquare club={player.team} /> : 'No club'}
                        {league ? (
                          <span className="min-w-0 truncate">{ownerLabel(player.id, league)}</span>
                        ) : null}
                      </span>
                      <RowChevron className="absolute right-3 top-4 md:hidden" />
                    </th>
                    {league ? (
                      <td
                        className={cn(tableStyles.td, 'max-w-44 px-2 py-2 text-sm max-md:hidden')}
                      >
                        <OwnerCell playerId={player.id} league={league} />
                      </td>
                    ) : null}
                    <td
                      data-label="GP"
                      className={cn(
                        tableStyles.td,
                        tableStyles.number,
                        'px-2 py-2 text-muted-foreground',
                        phoneRow.stat,
                        sortKey === 'games' && phoneRow.ranked
                      )}
                    >
                      {player.games || '–'}
                    </td>
                    {PLAYERS_CATEGORY_COLUMNS.map((column, index) => (
                      <td
                        key={column.key}
                        data-label={column.shortLabel}
                        className={cn(
                          tableStyles.td,
                          tableStyles.number,
                          'px-2 py-2 text-foreground',
                          phoneRow.stat,
                          sortKey === column.key && phoneRow.ranked
                        )}
                      >
                        {formatPlayerAverage(player.averages[index])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CategoryLegend categories={PLAYERS_CATEGORY_COLUMNS.map((column) => column.key)}>
            <LegendItem short="GP" className="md:hidden">
              Games played
            </LegendItem>
          </CategoryLegend>
          {nextPageCount > 0 ? (
            <button
              type="button"
              onClick={() => setExtraPages((pages) => pages + 1)}
              className={buttonStyles({ className: 'mx-auto max-md:w-full' })}
            >
              Show {nextPageCount} more {nextPageCount === 1 ? 'player' : 'players'}
            </button>
          ) : null}
        </>
      ) : (
        <EmptyState
          title="No players match those filters"
          headingLevel={2}
          message="Clear the search field and the filters to see every player."
          className="border border-border bg-card"
        />
      )}
    </div>
  );
}
