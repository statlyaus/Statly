import {
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import { readPerGameValue } from '@/lib/players/readPerGameValue';
import type { Player, PlayerSeasonStatSource } from '@/types/players';

export type PlayersSortKey = 'name' | 'games' | FantasyCategoryKey;
export type PlayersSortDir = 'asc' | 'desc';

export const PLAYERS_PAGE_SIZE = 50;
export const PLAYERS_PHONE_PAGE_SIZE = 25;
export const PLAYER_POSITION_OPTIONS = ['DEF', 'MID', 'RUC', 'FWD'] as const;

export function matchesPositionFilter(
  position: string | null | undefined,
  positionFilter: string
): boolean {
  if (!positionFilter || positionFilter === 'ALL') return true;
  if (!position) return false;
  return position
    .toUpperCase()
    .split(/[/,\s]+/)
    .includes(positionFilter.toUpperCase());
}

export const PLAYERS_CATEGORY_COLUMNS = REAL_DATA_NINE_CATEGORY_PRESET.map((key) => ({
  key,
  label: FANTASY_CATEGORIES[key].label,
  shortLabel: FANTASY_CATEGORIES[key].shortLabel ?? FANTASY_CATEGORIES[key].label,
}));

const VALID_SORT_KEYS = new Set<string>(['name', 'games', ...REAL_DATA_NINE_CATEGORY_PRESET]);

export function parsePlayersSortKey(value: string | null): PlayersSortKey {
  if (value && VALID_SORT_KEYS.has(value)) {
    return value as PlayersSortKey;
  }
  return 'name';
}

export function parsePlayersSortDir(value: string | null, sortKey: PlayersSortKey): PlayersSortDir {
  if (value === 'asc' || value === 'desc') return value;
  return sortKey === 'name' ? 'asc' : 'desc';
}

/**
 * One player as the browser gets them: what the table shows and nothing else. A full `Player` holds
 * every stat three times over, which came to 1.6 MB for the whole pool.
 */
export interface PlayersPageRow {
  id: string;
  name: string;
  team?: string;
  position?: string;
  games: number;
  /** Per-game values in the order of `PLAYERS_CATEGORY_COLUMNS`. */
  averages: (number | null)[];
}

/** The season source the stats came from; older records without one are season totals. */
function seasonSource(player: Player, games: number): PlayerSeasonStatSource {
  const recorded = player.statsSeason
    ? player.statsBySeason?.[String(player.statsSeason)]
    : undefined;
  if (recorded) return recorded;
  const stats = player.stats ?? {};
  return {
    games,
    dataThrough: null,
    stats,
    basisByStat: Object.fromEntries(Object.keys(stats).map((key) => [key, 'TOTAL' as const])),
  };
}

export function toPlayersPageRow(player: Player): PlayersPageRow {
  const games = Math.max(player.games ?? 0, 0);
  const source = seasonSource(player, games);
  return {
    id: player.id,
    name: player.name,
    team: player.team,
    position: player.position,
    games,
    averages: PLAYERS_CATEGORY_COLUMNS.map(({ key }) => {
      const value = readPerGameValue(source, key);
      // Six places shorten the page, and drop the float noise that showed 0.45 as 0.4.
      return value === null ? null : Number(value.toFixed(6));
    }),
  };
}

function sortValue(player: PlayersPageRow, key: PlayersSortKey): string | number | null {
  if (key === 'name') return player.name;
  if (key === 'games') return player.games || null;
  return player.averages[PLAYERS_CATEGORY_COLUMNS.findIndex((column) => column.key === key)];
}

export function formatPlayerAverage(value: number | null): string {
  if (value === null) return '–';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function filterAndSortPlayers(
  players: PlayersPageRow[],
  {
    query,
    teamFilter,
    positionFilter = 'ALL',
    sortKey,
    sortDir,
  }: {
    query: string;
    teamFilter: string;
    positionFilter?: string;
    sortKey: PlayersSortKey;
    sortDir: PlayersSortDir;
  }
): PlayersPageRow[] {
  const normalizedQuery = query.trim().toLowerCase();
  const direction = sortDir === 'asc' ? 1 : -1;

  return players
    .filter(
      (player) =>
        (teamFilter === 'ALL' || player.team === teamFilter) &&
        matchesPositionFilter(player.position, positionFilter) &&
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
}
