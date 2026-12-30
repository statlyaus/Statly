// src/types/players.ts
/**
 * Shared Statly types for players, rankings, and config.
 * Keep this file dependency-free so it can be imported from server/client.
 */

export type Numeric = number | null | undefined;
export type PlayerSeasonStatBasis = 'TOTAL' | 'PER_GAME';

export interface PlayerSeasonStatSource {
  club?: string | null;
  games: number;
  dataThrough: string | null;
  stats: Record<string, Numeric | string>;
  /** Unscaled count totals as reported, before partial-game scaling for per-game averages. */
  rawTotals?: Record<string, Numeric | string>;
  basisByStat: Record<string, PlayerSeasonStatBasis>;
}

/**
 * Base shape of a player record coming from your data source.
 * - `stats` should contain raw season totals unless you explicitly pass per-game later.
 */
export type PlayerBase = {
  id: string;
  name: string;
  team?: string;
  position?: 'DEF' | 'MID' | 'FWD' | 'RUC' | string;
  previousPosition?: string | null;
  games?: number;
  stats: Record<string, Numeric>;
};

// Canonical player shape used across the app
export interface Player extends Omit<PlayerBase, 'stats'> {
  stats?: Record<string, Numeric | string>;
  statsBySeason?: Record<string, PlayerSeasonStatSource>;
  statsSeason?: number;
  availableStatSeasons?: number[];
  avg?: number;
  averageScore?: number;
  projectedScore?: number;
  form?: number;
  /** What the current injury list says; null when he is not on it, absent when no current list was read. */
  injury?: string | null;
  summary?: string;

  // Optional detailed stats
  kicks?: number;
  handballs?: number;
  marks?: number;
  tackles?: number;
  goals?: number;
  hitouts?: number;
  clearances?: number;
  inside50s?: number;
  rebound50s?: number;
  contestedPossessions?: number;
  ownership?: number;

  // Optional ranks (if present in data)
  kicks_rank?: number;
  handballs_rank?: number;
  marks_rank?: number;
  tackles_rank?: number;
  goals_rank?: number;
  hitouts_rank?: number;
  clearances_rank?: number;
  inside50s_rank?: number;
  rebound50s_rank?: number;
  contestedPossessions_rank?: number;
}

export interface PlayerSearchResult {
  id: string;
  name: string;
  team: string;
  position: string;
  totalGames: number;
  totalScore: number;
  averageScore: number;
  latestRound: number;
}
