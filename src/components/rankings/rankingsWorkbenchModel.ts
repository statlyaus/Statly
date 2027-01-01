import { matchesPositionFilter } from '@/lib/players/nineCategoryTable';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export type RankingsWindow = 'season' | 'last3' | 'last5' | 'last10';
export type RankingsDisplayMode = 'perGame' | 'zScore';
export type RankingsSortKey = 'rank' | 'playerName' | 'games' | 'overall' | FantasyCategoryKey;
export type RankingsSortDir = 'asc' | 'desc';

export interface RankingsWindowOption {
  value: RankingsWindow;
  label: string;
}

export const RANKINGS_WINDOW_OPTIONS: readonly RankingsWindowOption[] = [
  { value: 'season', label: 'Full season' },
  { value: 'last3', label: 'Last 3 games' },
  { value: 'last5', label: 'Last 5 games' },
  { value: 'last10', label: 'Last 10 games' },
] as const;

const VALID_WINDOWS = new Set<string>(RANKINGS_WINDOW_OPTIONS.map((option) => option.value));

export function normalizeRankingsWindow(raw?: string | null): RankingsWindow {
  return raw && VALID_WINDOWS.has(raw) ? (raw as RankingsWindow) : 'season';
}

export interface MinGamesOption {
  value: number;
  label: string;
}

const MIN_GAMES_OPTIONS: readonly MinGamesOption[] = [
  { value: 0, label: 'Any' },
  { value: 3, label: '3+' },
  { value: 5, label: '5+' },
  { value: 10, label: '10+' },
] as const;

/** The most games a player can have in each window. */
const WINDOW_GAMES: Record<RankingsWindow, number> = {
  season: Infinity,
  last3: 3,
  last5: 5,
  last10: 10,
};

/** Only minimums a player can reach in the window. */
export function minGamesOptionsFor(period: RankingsWindow): readonly MinGamesOption[] {
  return MIN_GAMES_OPTIONS.filter((option) => option.value <= WINDOW_GAMES[period]);
}

export interface RankingsWorkbenchPlayer {
  playerId: string;
  playerName: string;
  team: string;
  position: string;
  games: number;
  overall: number;
  rank: number;
  categories: Partial<
    Record<
      FantasyCategoryKey,
      {
        /** Null when the player never reported the stat. */
        perGame: number | null;
        zScore: number | null;
      }
    >
  >;
}

export interface RankingsWorkbenchRow {
  player: RankingsWorkbenchPlayer;
  effectiveOverall: number;
  effectiveRank: number;
  /** Positive means moved up (e.g. rank 20 -> 6 is +14); negative means moved down. */
  rankDelta: number;
}

export interface ComputeWorkbenchRowsInput {
  players: readonly RankingsWorkbenchPlayer[];
  categories: readonly FantasyCategoryKey[];
  puntedCategories: readonly FantasyCategoryKey[];
  positionFilter: string;
  dppOnly: boolean;
  minGames: number;
  query: string;
  sortKey: RankingsSortKey;
  sortDir: RankingsSortDir;
}

export function buildRankingsHref(params: {
  season?: number | null;
  period?: RankingsWindow;
  leagueId?: string | null;
}): string {
  const search = new URLSearchParams();
  if (params.season && Number.isFinite(params.season) && params.season > 0) {
    search.set('season', String(params.season));
  }
  if (params.period && params.period !== 'season') {
    search.set('period', params.period);
  }
  if (params.leagueId) {
    search.set('league', params.leagueId);
  }
  const qs = search.toString();
  return qs ? `/rankings?${qs}` : '/rankings';
}

export function isDualPositionPlayer(position: string | null | undefined): boolean {
  if (!position) return false;
  const tokens = new Set(
    position
      .toUpperCase()
      .split(/[/,\s]+/)
      .filter(Boolean)
  );
  return tokens.size >= 2;
}

/** The punts that apply to these categories. Punting every one of them counts as punting none. */
export function activePunts(
  punted: readonly FantasyCategoryKey[],
  categories: readonly FantasyCategoryKey[]
): FantasyCategoryKey[] {
  const inUse = punted.filter((item) => categories.includes(item));
  return inUse.length < categories.length ? inUse : [];
}

export function togglePuntedCategory(
  allPunted: readonly FantasyCategoryKey[],
  category: FantasyCategoryKey,
  categories: readonly FantasyCategoryKey[]
): FantasyCategoryKey[] {
  // Punts of categories this league lacks are kept, for when the league changes back.
  const punted = [
    ...allPunted.filter((item) => !categories.includes(item)),
    ...activePunts(allPunted, categories),
  ];
  if (punted.includes(category)) {
    return punted.filter((item) => item !== category);
  }
  const puntedSet = new Set(punted);
  const remainingAfterToggle = categories.filter(
    (item) => item !== category && !puntedSet.has(item)
  ).length;
  if (remainingAfterToggle < 1) {
    return [...punted];
  }
  return [...punted, category];
}

function getRowSortValue(row: RankingsWorkbenchRow, key: RankingsSortKey): string | number | null {
  if (key === 'rank') return row.effectiveRank;
  if (key === 'playerName') return row.player.playerName;
  if (key === 'games') return row.player.games;
  if (key === 'overall') return Number.isFinite(row.effectiveOverall) ? row.effectiveOverall : null;
  const zScore = row.player.categories?.[key]?.zScore;
  return typeof zScore === 'number' && Number.isFinite(zScore) ? zScore : null;
}

export function computeWorkbenchRows({
  players,
  categories,
  puntedCategories,
  positionFilter,
  dppOnly,
  minGames,
  query,
  sortKey,
  sortDir,
}: ComputeWorkbenchRowsInput): RankingsWorkbenchRow[] {
  const puntedSet = new Set(activePunts(puntedCategories, categories));
  const hasPunts = puntedSet.size > 0;
  const activeCategories = categories.filter((cat) => !puntedSet.has(cat));

  let rankedRows: RankingsWorkbenchRow[];

  if (!hasPunts) {
    rankedRows = players.map((player) => ({
      player,
      effectiveOverall: player.overall,
      effectiveRank: player.rank,
      rankDelta: 0,
    }));
  } else {
    const scored = players.map((player) => {
      let effectiveOverall = 0;
      for (const cat of activeCategories) {
        const z = player.categories?.[cat]?.zScore;
        if (typeof z === 'number' && Number.isFinite(z)) {
          effectiveOverall += z;
        }
      }
      return { player, effectiveOverall };
    });

    scored.sort(
      (left, right) =>
        right.effectiveOverall - left.effectiveOverall ||
        left.player.rank - right.player.rank ||
        left.player.playerName.localeCompare(right.player.playerName)
    );

    rankedRows = scored.map((entry, index) => {
      const effectiveRank = index + 1;
      return {
        player: entry.player,
        effectiveOverall: entry.effectiveOverall,
        effectiveRank,
        rankDelta: entry.player.rank - effectiveRank,
      };
    });
  }

  const normalizedQuery = query.trim().toLowerCase();
  const direction = sortDir === 'asc' ? 1 : -1;

  return rankedRows
    .filter(({ player }) => {
      if (!matchesPositionFilter(player.position, positionFilter)) return false;
      if (dppOnly && !isDualPositionPlayer(player.position)) return false;
      if (minGames > 0 && player.games < minGames) return false;
      if (
        normalizedQuery.length > 0 &&
        !player.playerName.toLowerCase().includes(normalizedQuery) &&
        !player.team.toLowerCase().includes(normalizedQuery)
      ) {
        return false;
      }
      return true;
    })
    .sort((left, right) => {
      const leftValue = getRowSortValue(left, sortKey);
      const rightValue = getRowSortValue(right, sortKey);
      if (leftValue === null && rightValue === null) {
        return left.effectiveRank - right.effectiveRank;
      }
      if (leftValue === null) return 1;
      if (rightValue === null) return -1;
      if (typeof leftValue === 'number' && typeof rightValue === 'number') {
        return (leftValue - rightValue) * direction || left.effectiveRank - right.effectiveRank;
      }
      return String(leftValue).localeCompare(String(rightValue)) * direction;
    });
}

export function formatRankDelta(delta: number): string | null {
  if (delta > 0) return `up ${delta}`;
  if (delta < 0) return `down ${Math.abs(delta)}`;
  return null;
}

export function formatZScore(zScore: number): string {
  if (!Number.isFinite(zScore) || Math.abs(zScore) < 0.05) return '0.0';
  return zScore > 0 ? `+${zScore.toFixed(1)}` : `−${Math.abs(zScore).toFixed(1)}`;
}
