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

export function getPlayerGamesPlayed(player: Player): number {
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
    games: getPlayerGamesPlayed(player),
    dataThrough: null,
    stats,
    basisByStat: Object.fromEntries(Object.keys(stats).map((key) => [key, 'TOTAL' as const])),
  };
}

export function getPlayerPerGame(player: Player, key: FantasyCategoryKey): number | null {
  return readPerGameValue(seasonSource(player), key);
}

function sortValue(player: Player, key: PlayersSortKey): string | number | null {
  if (key === 'name') return player.name;
  if (key === 'games') return getPlayerGamesPlayed(player) || null;
  return getPlayerPerGame(player, key);
}

export function formatPlayerAverage(value: number | null): string {
  if (value === null) return '–';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function filterAndSortPlayers(
  players: Player[],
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
): Player[] {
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
