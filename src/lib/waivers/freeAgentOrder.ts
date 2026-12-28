import { isFantasyCategoryKey, type FantasyCategoryKey } from '@/types/fantasyCategories';

/**
 * How free agents are searched, filtered by position/availability/games and ranked. The server uses
 * it over the whole pool before paging and the waivers page over the rows it has loaded, so both
 * agree on the order.
 */
export const FREE_AGENT_BASE_SORTS = [
  'statlyZ',
  'needFit',
  'games',
  'rosteredPct',
  'name',
  'position',
  'club',
] as const;
export type FreeAgentBaseSort = (typeof FREE_AGENT_BASE_SORTS)[number];
export type FreeAgentSort = FreeAgentBaseSort | `category:${FantasyCategoryKey}`;
export type FreeAgentSortDir = 'asc' | 'desc';
export type FreeAgentAvailability = 'ALL' | 'FREE_AGENT' | 'WAIVERS';
export type FreeAgentCategoryDirection = 'HIGH_WINS' | 'LOW_WINS';

export interface RankedFreeAgent {
  id: string;
  name: string;
  club?: string | null;
  position?: string | null;
  /** Missing when he has no stats in the league's categories; 0 is an average player. */
  statlyZScore?: number | null;
  statlyZBreakdown?: ReadonlyArray<{
    category: FantasyCategoryKey;
    value: number;
    zScore: number;
  }> | null;
  stats?: Partial<Record<FantasyCategoryKey, number>> | null;
  gamesPlayed?: number | null;
  rosteredPct?: number | null;
  ownership?: number | null;
  waiverOnly?: boolean | null;
}

const TEXT_SORTS = new Set<FreeAgentSort>(['name', 'position', 'club']);

export function defaultFreeAgentSortDir(sort: FreeAgentSort): FreeAgentSortDir {
  return TEXT_SORTS.has(sort) ? 'asc' : 'desc';
}

export function readFreeAgentSort(value: string | null | undefined): FreeAgentSort {
  if (!value) return 'statlyZ';
  const base = FREE_AGENT_BASE_SORTS.find((sort) => sort === value);
  if (base) return base;
  if (value.startsWith('category:')) {
    const key = value.slice('category:'.length);
    if (isFantasyCategoryKey(key)) return `category:${key}`;
  }
  return 'statlyZ';
}

export function readFreeAgentSortDir(
  value: string | null | undefined,
  sort: FreeAgentSort
): FreeAgentSortDir {
  if (value === 'asc' || value === 'desc') return value;
  return defaultFreeAgentSortDir(sort);
}

export function readFreeAgentAvailability(value: string | null | undefined): FreeAgentAvailability {
  const upper = value?.trim().toUpperCase();
  if (upper === 'FREE_AGENT' || upper === 'WAIVERS') return upper;
  return 'ALL';
}

export function parseFocusCategories(
  raw: string | readonly string[] | null | undefined,
  allowed?: readonly FantasyCategoryKey[]
): FantasyCategoryKey[] {
  if (!raw) return [];
  const parts = typeof raw === 'string' ? raw.split(',') : raw;
  const allowedSet = allowed && allowed.length > 0 ? new Set(allowed) : null;
  const seen = new Set<FantasyCategoryKey>();
  const result: FantasyCategoryKey[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!isFantasyCategoryKey(trimmed) || seen.has(trimmed)) continue;
    if (allowedSet && !allowedSet.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function roundTwo(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Sum of a player's category Z-scores across the focused categories, or undefined when he has no
 * reported stats in them (so unplayed players stay last instead of looking league-average at 0).
 */
export function computeFitZScore(
  player: Pick<RankedFreeAgent, 'statlyZBreakdown' | 'statlyZScore'>,
  focusCategories?: readonly FantasyCategoryKey[]
): number | undefined {
  if (!focusCategories || focusCategories.length === 0) {
    return typeof player.statlyZScore === 'number' && Number.isFinite(player.statlyZScore)
      ? player.statlyZScore
      : undefined;
  }
  const focusSet = new Set(focusCategories);
  const matched = (player.statlyZBreakdown ?? []).filter(
    (entry) => focusSet.has(entry.category) && Number.isFinite(entry.zScore)
  );
  if (matched.length === 0) return undefined;
  return roundTwo(matched.reduce((sum, entry) => sum + entry.zScore, 0));
}

/** "DEF/MID" is both DEF and MID. */
export function splitPositions(position: string | null | undefined): string[] {
  return (position ?? '')
    .split('/')
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);
}

export function listFreeAgentPositions(players: readonly RankedFreeAgent[]): string[] {
  return [...new Set(players.flatMap((player) => splitPositions(player.position)))].sort();
}

export function matchesFreeAgentFilters(
  player: RankedFreeAgent,
  filters: {
    search?: string;
    position?: string;
    availability?: string;
    minGames?: number;
  }
): boolean {
  const search = filters.search?.trim().toLowerCase() ?? '';
  const position = filters.position?.trim().toUpperCase() || 'ALL';
  const availability = readFreeAgentAvailability(filters.availability);
  const minGames = typeof filters.minGames === 'number' ? filters.minGames : 0;
  const positions = splitPositions(player.position);

  const matchesPosition =
    position === 'ALL' ||
    (position === 'DPP' ? positions.length > 1 : positions.includes(position));
  if (!matchesPosition) return false;

  if (availability === 'FREE_AGENT' && player.waiverOnly !== false) return false;
  if (availability === 'WAIVERS' && player.waiverOnly !== true) return false;
  if (minGames > 0 && (player.gamesPlayed ?? 0) < minGames) return false;

  return [player.name, player.club, player.position].some((value) =>
    (value ?? '').toLowerCase().includes(search)
  );
}

export interface CompareFreeAgentsOptions {
  sortDir?: FreeAgentSortDir;
  focusCategories?: readonly FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>;
}

function readNumericSortValue(
  player: RankedFreeAgent,
  sort: Exclude<FreeAgentSort, 'name' | 'position' | 'club'>,
  options: CompareFreeAgentsOptions
): number | null {
  if (sort === 'statlyZ') {
    return typeof player.statlyZScore === 'number' && Number.isFinite(player.statlyZScore)
      ? player.statlyZScore
      : null;
  }
  if (sort === 'needFit') {
    const fit = computeFitZScore(player, options.focusCategories);
    return fit ?? null;
  }
  if (sort === 'games') {
    return typeof player.gamesPlayed === 'number' && Number.isFinite(player.gamesPlayed)
      ? player.gamesPlayed
      : null;
  }
  if (sort === 'rosteredPct') {
    const pct = player.rosteredPct ?? player.ownership;
    return typeof pct === 'number' && Number.isFinite(pct) ? pct : null;
  }
  const category = sort.slice('category:'.length) as FantasyCategoryKey;
  const breakdownEntry = player.statlyZBreakdown?.find((entry) => entry.category === category);
  if (breakdownEntry && Number.isFinite(breakdownEntry.zScore)) {
    return breakdownEntry.zScore;
  }
  const raw = player.stats?.[category];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  return options.categoryDirections?.[category] === 'LOW_WINS' ? -raw : raw;
}

function compareNullableNumbers(
  left: number | null,
  right: number | null,
  dir: FreeAgentSortDir
): number {
  if (left === null || right === null) return Number(left === null) - Number(right === null);
  return dir === 'asc' ? left - right : right - left;
}

/**
 * Best Statly Z (or requested metric) first with players who have no stats last, or A to Z; ties
 * fall back to name, then id, so a page boundary never moves.
 */
export function compareFreeAgents(
  sort: FreeAgentSort,
  options: CompareFreeAgentsOptions = {}
): (left: RankedFreeAgent, right: RankedFreeAgent) => number {
  const dir = options.sortDir ?? defaultFreeAgentSortDir(sort);
  const textSign = dir === 'desc' ? -1 : 1;

  return (left, right) => {
    let byKey = 0;
    if (sort === 'name') {
      byKey = left.name.localeCompare(right.name) * textSign;
    } else if (sort === 'position' || sort === 'club') {
      const l = left[sort] || null;
      const r = right[sort] || null;
      if (l === null || r === null) {
        byKey = Number(l === null) - Number(r === null);
      } else {
        byKey = l.localeCompare(r) * textSign;
      }
    } else {
      byKey = compareNullableNumbers(
        readNumericSortValue(left, sort, options),
        readNumericSortValue(right, sort, options),
        dir
      );
    }
    return byKey || left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
  };
}
