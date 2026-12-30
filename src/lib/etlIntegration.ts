// ETL record shapes and the transform into the legacy player-stat format. Server reads of the ETL
// collections live in src/server/etl/etlRoundData.ts.

import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

export interface ETLPlayerStats {
  match_uid: string;
  player_uid: string;
  /** The Statly player, once a reviewed link exists; set on the live read only. */
  player_id?: string | null;
  /** The name the ETL stored; older callers derive one from `player_uid`. */
  player_name?: string;
  team: string;
  team_abbr?: string;
  season: number;
  round_number: number;
  source: string;
  last_seen_at: string;
  stats: {
    kicks?: number | null;
    handballs?: number | null;
    disposals?: number | null;
    marks?: number | null;
    tackles?: number | null;
    goals?: number | null;
    behinds?: number | null;
    hitouts?: number | null;
    /** The ETL writes these three in snake case (etl/normalizePlayerRow.ts). */
    hit_outs?: number | null;
    inside_50s?: number | null;
    rebound_50s?: number | null;
    clearances?: number | null;
    inside50s?: number | null;
    rebound50s?: number | null;
    clangers?: number | null;
    contested_possessions?: number | null;
    uncontested_possessions?: number | null;
    frees_for?: number | null;
    frees_against?: number | null;
    one_percenters?: number | null;
    goal_assists?: number | null;
    turnovers?: number | null;
    intercepts?: number | null;
    metres_gained?: number | null;
    contested_marks?: number | null;
    effective_disposals?: number | null;
    disposal_efficiency?: number | null;
    score_involvements?: number | null;
    minutes?: number | null;
    tog_pct?: number | null;
  };
}

export interface ETLMatch {
  match_uid: string;
  season: number;
  round_number: number;
  home_team: string;
  away_team: string;
  venue?: string;
  start_time_utc: string;
  status: 'scheduled' | 'in_progress' | 'final';
  /** Recorded as abandoned without a result (`AflMatchResult`); such a game also reads as final. */
  abandoned?: boolean;
  confirmed_bye_teams?: string[];
  provider_ids?: Record<string, unknown>;
}

export type ETLRoundMatchesResult =
  { ok: true; matches: ETLMatch[] } | { ok: false; error: unknown };

export type ETLRoundPlayerStatsResult =
  { ok: true; stats: ETLPlayerStats[] } | { ok: false; error: unknown };

export type NineCategoryKey = (typeof REAL_DATA_NINE_CATEGORY_PRESET)[number];

export interface LegacyPlayerStat {
  /** The Footywire id, which has no page on Statly; `playerId` does. */
  id: string;
  playerId: string | null;
  name: string;
  team: string;
  position: string;
  /** The nine league categories; null when the provider did not report the stat. */
  categories: Record<NineCategoryKey, number | null>;
  hitouts: number | null;
  round: number;
  season: number;
  lastUpdated: string;
  source: string;
}

type ETLStatKey = keyof ETLPlayerStats['stats'];

// The ETL's keys for each category, snake case first (what etl/normalizePlayerRow.ts writes).
const NINE_CATEGORY_ETL_KEYS: Record<NineCategoryKey, ETLStatKey[]> = {
  goals: ['goals'],
  scoreInvolvements: ['score_involvements'],
  metresGained: ['metres_gained'],
  contestedPossessions: ['contested_possessions'],
  clearances: ['clearances'],
  tackles: ['tackles'],
  intercepts: ['intercepts'],
  contestedMarks: ['contested_marks'],
  disposalEffPct: ['disposal_efficiency'],
};

function readStat(stats: ETLPlayerStats['stats'], keys: ETLStatKey[]): number | null {
  for (const key of keys) {
    const value = stats[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

/**
 * Transform ETL stats to the Match Centre's player rows: the nine categories and hit-outs, with
 * null (shown as "-") for a stat the provider did not report.
 */
export function transformToLegacyPlayerStats(
  etlStats: ETLPlayerStats[],
  profiles?: Record<string, { position?: string }>
): LegacyPlayerStat[] {
  return etlStats.map((stat) => {
    const profile = profiles?.[stat.player_uid];
    // No invented position: an unknown one stays empty and the page leaves the badge out.
    const position = profile?.position ?? '';
    return {
      id: stat.player_uid,
      playerId: stat.player_id ?? null,
      name: stat.player_name || stat.player_uid.replace('ply_', '').replace(/_/g, ' '),
      team: stat.team,
      position,
      categories: Object.fromEntries(
        REAL_DATA_NINE_CATEGORY_PRESET.map((key) => [
          key,
          readStat(stat.stats, NINE_CATEGORY_ETL_KEYS[key]),
        ])
      ) as Record<NineCategoryKey, number | null>,
      hitouts: readStat(stat.stats, ['hit_outs', 'hitouts']),
      round: stat.round_number,
      season: stat.season,
      lastUpdated: stat.last_seen_at,
      source: stat.source,
    };
  });
}
