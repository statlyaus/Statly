import type { Player, PlayerSeasonStatSource } from '@/types/players';
import type { MatchLog } from '@/types/matchLogs';
import type { PlayerMatchRecord } from '@/server/players/playerMatchesReadModel';
import {
  categoryAggregation,
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import { pooledRatio, sumRatioGames } from '@/lib/players/ratioStats';

export const categoryProfile = REAL_DATA_NINE_CATEGORY_PRESET.map((key) => ({
  key,
  label: FANTASY_CATEGORIES[key].label,
  shortLabel: FANTASY_CATEGORIES[key].shortLabel,
}));

/** One row of `GET /api/players/[id]/matches`, with its stats under the category keys. */
export function toMatchLog(match: PlayerMatchRecord): MatchLog {
  const { stats } = match;
  return {
    season: match.season,
    round: match.round,
    opponent: match.opponent,
    goals: stats.goals,
    disposals: stats.disposals,
    marks: stats.marks,
    tackles: stats.tackles,
    clearances: stats.clearances,
    metresGained: stats.metres_gained,
    inside50s: stats.inside_50s,
    rebound50s: stats.rebound_50s,
    hitouts: stats.hitouts,
    intercepts: stats.intercepts,
    goalAssists: stats.goal_assists,
    scoreInvolvements: stats.score_involvements,
    effectiveDisposals: stats.effective_disposals,
    disposalEffPct: stats.disposal_efficiency,
    contestedMarks: stats.contested_marks,
    contestedPossessions: stats.contested_possessions,
    matchDate: match.matchDate,
    venue: match.venue,
    statlyZScore: match.statlyZScore,
    categoryZScores: match.categoryZScores,
    totalValue: match.totalValue,
  };
}

export function readPlayerNumber(player: Player, key: string): number | null {
  const aliases: Record<string, string[]> = {
    goalAssists: ['goal_assists'],
    inside50s: ['inside_50s'],
    rebound50s: ['rebound_50s'],
    metresGained: ['metres_gained'],
    scoreInvolvements: ['score_involvements'],
    effectiveDisposals: ['effective_disposals'],
    disposalEffPct: ['disposal_efficiency', 'disposalEfficiency'],
    contestedMarks: ['contested_marks'],
    contestedPossessions: ['contested_possessions'],
  };
  const direct = player[key as keyof Player];
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct;

  const stat = player.stats?.[key];
  if (typeof stat === 'number' && Number.isFinite(stat)) return stat;
  if (typeof stat === 'string') {
    const parsed = Number(stat);
    return Number.isFinite(parsed) ? parsed : null;
  }

  for (const alias of aliases[key] ?? []) {
    const aliasStat = player.stats?.[alias];
    if (typeof aliasStat === 'number' && Number.isFinite(aliasStat)) return aliasStat;
    if (typeof aliasStat === 'string') {
      const parsed = Number(aliasStat);
      if (Number.isFinite(parsed)) return parsed;
    }
  }

  return null;
}

export function readMatchCategory(log: MatchLog, key: string): number | null {
  const value = log[key as keyof MatchLog];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

export function readStatlyValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function readPlayerStatlyValue(player: Player): number | null {
  const source = player as Player & {
    statlyZScore?: unknown;
    totalValue?: unknown;
    overall?: unknown;
    rank?: unknown;
  };
  return (
    readStatlyValue(source.statlyZScore) ??
    readStatlyValue(source.totalValue) ??
    readStatlyValue(source.overall)
  );
}

export function readMatchStatlyValue(log: MatchLog): number | null {
  return readStatlyValue(log.statlyZScore) ?? readStatlyValue(log.totalValue);
}

export function readMatchCategoryZ(log: MatchLog, key: string): number | null {
  const value = log.categoryZScores?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function formatNumber(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return '-';
  return value.toLocaleString('en-AU', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

export function formatStatlyZ(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return '-';
  const rounded = Number(value.toFixed(digits));
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const formatted = Math.abs(normalized).toLocaleString('en-AU', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
  if (normalized > 0) return `+${formatted}`;
  if (normalized < 0) return `-${formatted}`;
  return formatted;
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** A category's per-game average over these matches; DE% is pooled by disposals, as Rankings has it. */
export function averageMatchCategory(
  matchLogs: MatchLog[],
  key: FantasyCategoryKey
): number | null {
  const aggregation = categoryAggregation(key);
  if (aggregation.kind === 'ratio') {
    return pooledRatio(sumRatioGames(matchLogs, aggregation, readMatchCategory), aggregation.scale);
  }
  const values = matchLogs
    .map((log) => readMatchCategory(log, key))
    .filter((value): value is number => value !== null);
  return average(values);
}

export function averageMatchCategoryZ(matchLogs: MatchLog[], key: string): number | null {
  const values = matchLogs
    .map((log) => readMatchCategoryZ(log, key))
    .filter((value): value is number => value !== null);
  return average(values);
}

/** The stored season the page shows, for a player whose matches were not returned. */
export function readShownSeason(player: Player): PlayerSeasonStatSource | null {
  return player.statsBySeason?.[String(player.statsSeason)] ?? null;
}

export function buildTrendLabel(
  recentAverage: number | null,
  seasonAverage: number | null
): string {
  if (recentAverage === null || seasonAverage === null) return 'No value trend';
  const delta = recentAverage - seasonAverage;
  if (Math.abs(delta) < 0.5) return 'Holding level';
  return delta > 0
    ? `Up ${formatNumber(delta, 2)} Z`
    : `Down ${formatNumber(Math.abs(delta), 2)} Z`;
}

export function hasAggregateStats(player: Player): boolean {
  if (typeof player.games === 'number' && player.games > 0) return true;
  return categoryProfile.some((category) => readPlayerNumber(player, category.key) !== null);
}

export function buildCoverageLabel(player: Player, matchLogCount: number): string {
  const games = typeof player.games === 'number' && player.games > 0 ? player.games : null;
  if (matchLogCount > 0) return `${matchLogCount} match logs`;
  if (games !== null) return `${games} season games, no match logs`;
  return 'No match logs';
}

export function getInjuryLabel(player: Player): string | null {
  const injury = typeof player.injury === 'string' ? player.injury.trim() : '';
  if (!injury || ['home', 'away', 'unknown', '-'].includes(injury.toLowerCase())) return null;
  return injury;
}
