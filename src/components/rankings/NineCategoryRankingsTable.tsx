'use client';

import React, { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDown, Flame, Minus, Search, Star, TrendingDown, TrendingUp } from 'lucide-react';

import {
  fieldLabelStyles,
  fieldStyles,
  focusInset,
  tableStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/utils';
import {
  FANTASY_CATEGORIES,
  formatStatValue,
  REAL_DATA_NINE_CATEGORY_PRESET,
} from '@/types/fantasyCategories';

type RankingCategory = (typeof REAL_DATA_NINE_CATEGORY_PRESET)[number];
type RankingsSortKey = 'rank' | 'playerName' | 'games' | 'overall' | RankingCategory;
type RankingsSortDir = 'asc' | 'desc';

const POSITION_OPTIONS = ['DEF', 'MID', 'RUC', 'FWD'] as const;

export interface PlayerCategoryRanking {
  playerId: string;
  playerName: string;
  team: string;
  position: string;
  games: number;
  overall: number;
  rank: number;
  categories: Partial<
    Record<
      RankingCategory,
      {
        /** Null when the player never reported the stat. */
        perGame: number | null;
        zScore: number | null;
      }
    >
  >;
}

interface Props {
  players: PlayerCategoryRanking[];
  seasons?: number[];
  season?: number | null;
}

// The league's nine categories, labelled from their definitions.
const CATEGORY_COLUMNS = REAL_DATA_NINE_CATEGORY_PRESET.map((key) => ({
  key,
  label: FANTASY_CATEGORIES[key].label,
  shortLabel: FANTASY_CATEGORIES[key].shortLabel ?? FANTASY_CATEGORIES[key].label,
}));

function matchesPosition(position: string | undefined, filter: string): boolean {
  if (!filter || filter === 'ALL') return true;
  if (!position) return false;
  return position
    .toUpperCase()
    .split(/[/,\s]+/)
    .includes(filter.toUpperCase());
}

function getSortValue(player: PlayerCategoryRanking, key: RankingsSortKey): string | number | null {
  if (key === 'rank') return player.rank;
  if (key === 'playerName') return player.playerName;
  if (key === 'games') return player.games;
  if (key === 'overall') return Number.isFinite(player.overall) ? player.overall : null;
  return player.categories?.[key]?.perGame ?? null;
}

function NineCategoryRankingsTable({
  players,
  seasons = [],
  season = null,
}: Props): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<RankingsSortKey>('rank');
  const [sortDir, setSortDir] = useState<RankingsSortDir>('asc');

  const filteredPlayers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const direction = sortDir === 'asc' ? 1 : -1;
    return players
      .filter(
        (player) =>
          matchesPosition(player.position, positionFilter) &&
          (normalizedQuery.length === 0 ||
            player.playerName.toLowerCase().includes(normalizedQuery) ||
            player.team.toLowerCase().includes(normalizedQuery))
      )
      .sort((left, right) => {
        const leftValue = getSortValue(left, sortKey);
        const rightValue = getSortValue(right, sortKey);
        if (leftValue === null && rightValue === null) return left.rank - right.rank;
        if (leftValue === null) return 1;
        if (rightValue === null) return -1;
        if (typeof leftValue === 'number' && typeof rightValue === 'number') {
          return (leftValue - rightValue) * direction || left.rank - right.rank;
        }
        return String(leftValue).localeCompare(String(rightValue)) * direction;
      });
  }, [players, positionFilter, query, sortDir, sortKey]);

  const sortBy = (key: RankingsSortKey) => {
    const nextDir: RankingsSortDir =
      key === sortKey
        ? sortDir === 'asc'
          ? 'desc'
          : 'asc'
        : key === 'rank' || key === 'playerName'
          ? 'asc'
          : 'desc';
    setSortKey(key);
    setSortDir(nextDir);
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

  const getStatColor = (zScore: number) => {
    if (zScore >= 2) return 'text-background bg-success';
    if (zScore >= 1) return 'text-success bg-success-soft';
    if (zScore >= 0.5) return 'text-secondary-foreground bg-secondary';
    if (zScore >= -0.5) return 'text-foreground bg-muted';
    if (zScore >= -1) return 'text-warning-text bg-warning-soft';
    return 'border border-foreground bg-card text-foreground';
  };

  const getStatTier = (zScore: number): { icon: React.JSX.Element; label: string } => {
    const className = 'mx-auto size-3.5';
    if (zScore >= 2) {
      return { icon: <Flame aria-hidden="true" className={className} />, label: 'Elite' };
    }
    if (zScore >= 1) {
      return { icon: <Star aria-hidden="true" className={className} />, label: 'Excellent' };
    }
    if (zScore >= 0.5) {
      return {
        icon: <TrendingUp aria-hidden="true" className={className} />,
        label: 'Above average',
      };
    }
    if (zScore >= -0.5) {
      return { icon: <Minus aria-hidden="true" className={className} />, label: 'Average' };
    }
    if (zScore >= -1) {
      return {
        icon: <TrendingDown aria-hidden="true" className={className} />,
        label: 'Below average',
      };
    }
    return { icon: <ArrowDown aria-hidden="true" className={className} />, label: 'Poor' };
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_140px] sm:items-end">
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
            {POSITION_OPTIONS.map((position) => (
              <option key={position} value={position}>
                {position}
              </option>
            ))}
          </select>
        </label>
        {seasons.length > 0 ? (
          <label className={fieldLabelStyles}>
            <span>Season</span>
            <select
              value={season ?? seasons[0]}
              onChange={(event) => {
                window.location.assign(
                  `/rankings?season=${encodeURIComponent(event.target.value)}`
                );
              }}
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

      <p className="text-sm font-medium text-muted-foreground" aria-live="polite">
        Showing {filteredPlayers.length} of {players.length}{' '}
        {players.length === 1 ? 'player' : 'players'}
      </p>

      {filteredPlayers.length === 0 ? (
        <EmptyState
          title={players.length === 0 ? 'No rankings available yet' : 'No matching players'}
          headingLevel={2}
          message={
            players.length === 0
              ? 'Season stats have not been recorded for this season yet.'
              : 'Try clearing your search or choosing another position filter.'
          }
        />
      ) : (
        <div className={cn(tableStyles.frame, 'relative overflow-hidden print:overflow-visible')}>
          <div
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
            tabIndex={0}
            role="region"
            aria-label="Nine category player rankings"
            className="overflow-x-auto [scrollbar-gutter:stable] focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-ring focus-visible:-outline-offset-[3px] lg:max-h-[80vh] lg:overflow-auto print:max-h-none print:overflow-visible"
          >
            <table className={cn(tableStyles.table, 'min-w-full')}>
              <caption className="sr-only">Nine category player rankings table</caption>
              <thead className="sticky top-0 z-10 border-b-[1.5px] border-foreground bg-muted print:static">
                <tr
                  className={cn(tableStyles.headRow, 'border-b-[1.5px] border-foreground bg-muted')}
                >
                  <th
                    scope="col"
                    aria-sort={ariaSort('rank')}
                    className={cn(tableStyles.th, 'bg-muted px-3 py-0 align-middle')}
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
                  {CATEGORY_COLUMNS.map(({ key, label, shortLabel }) => (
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
                        `${shortLabel}, ${label}`,
                        <abbr title={label} className="no-underline">
                          {shortLabel}
                        </abbr>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="bg-card">
                {filteredPlayers.map((player) => (
                  <tr key={player.playerId} className={cn(tableStyles.row, 'hover:bg-muted')}>
                    <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
                        {player.rank}
                      </span>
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
                        {Number.isFinite(player.overall) ? player.overall.toFixed(1) : '0.0'}
                      </span>
                    </td>

                    {CATEGORY_COLUMNS.map(({ key: cat, label }) => {
                      const perGame = player.categories?.[cat]?.perGame ?? null;
                      const z = player.categories?.[cat]?.zScore ?? null;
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
                      const tier = getStatTier(z);
                      return (
                        <td
                          key={cat}
                          className={cn(
                            tableStyles.td,
                            tableStyles.number,
                            'whitespace-nowrap px-2'
                          )}
                        >
                          <div className={`rounded px-1 py-1 text-xs ${getStatColor(z)}`}>
                            <div className="font-bold">
                              {formatStatValue(perGame, FANTASY_CATEGORIES[cat])}
                            </div>
                            <div className="mt-0.5 opacity-80">
                              {tier.icon}
                              <span className="sr-only"> {tier.label}</span>
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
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
