import type { FantasyCategoryKey, ScoringStatKey } from '@/types/fantasyCategories';

import type { CategoryTotals } from './matchupScoringEngine';

export type NormalizedGameStatus = 'scheduled' | 'live' | 'final' | 'unknown';

type RawValueRecord = Record<string, unknown>;

export interface RawLiveStatRow extends RawValueRecord {
  stats?: RawValueRecord;
}

export type RawRoundMatch = RawValueRecord;

export interface NormalizedLiveStatRow {
  playerId: string;
  matchId: string | null;
  /** The club the row was recorded for, as the provider names it. */
  team: string | null;
  /** The club's abbreviation (`team_abbr`), as the Statly match id (`matchUid`) spells it. */
  teamAbbr: string | null;
  round: number | null;
  season: number | null;
  gameStartsAt: Date | null;
  gameStatus: NormalizedGameStatus;
  statusUnavailable: boolean;
  confirmedDidNotPlay: boolean;
  /**
   * Only the stats the provider reported (every category, plus `disposals`, which team disposal
   * efficiency is computed from); an unreported stat is absent, never 0.
   */
  totals: CategoryTotals;
  /**
   * Stats the row has no value for. Disposal efficiency and effective disposals are left out when
   * the player had no disposals: there is nothing to report, so they are empty rather than missing.
   */
  unreportedCategories: ScoringStatKey[];
  lastSeenAt: Date | null;
  /** An in-play reading (`liveRoundStats.ts`). It says nothing about whether the game is over. */
  live?: true;
}

export interface NormalizedRoundMatchStatus {
  earliestStartAt: Date | null;
  latestEndAt: Date | null;
  anyLive: boolean;
  allFinal: boolean;
  hasUnavailableStatus: boolean;
  matches: Array<{
    matchId: string | null;
    startsAt: Date | null;
    status: NormalizedGameStatus;
    statusUnavailable: boolean;
  }>;
}

// Field names a stats row may carry for each category. The ETL stores Footywire stats under the
// snake_case names in etl/normalizePlayerRow.ts (`stats.hit_outs`, `stats.tog_pct`, ...); every
// category the ETL exports must list that name here. Disposal efficiency is stored as `disposal_efficiency`.
const CATEGORY_FIELD_ALIASES: Record<FantasyCategoryKey, string[]> = {
  goals: ['goals'],
  kicks: ['kicks'],
  handballs: ['handballs'],
  marks: ['marks'],
  tackles: ['tackles'],
  hitouts: ['hitouts', 'hit_outs'],
  clearances: ['clearances'],
  inside50s: ['inside50s', 'inside_50s'],
  rebound50s: ['rebound50s', 'rebound_50s'],
  clangers: ['clangers'],
  contestedPossessions: ['contestedPossessions', 'contested_possessions'],
  uncontestedPossessions: ['uncontestedPossessions', 'uncontested_possessions'],
  freesFor: ['freesFor', 'frees_for'],
  freesAgainst: ['freesAgainst', 'frees_against'],
  onePercenters: ['onePercenters', 'one_percenters'],
  goalAssists: ['goalAssists', 'goal_assists'],
  timeOnGroundPct: ['timeOnGroundPct', 'tog_pct', 'time_on_ground_percentage', 'time_on_ground'],
  disposalEffPct: ['disposalEffPct', 'disposal_efficiency'],
  turnovers: ['turnovers'],
  intercepts: ['intercepts'],
  metresGained: ['metresGained', 'metres_gained'],
  contestedMarks: ['contestedMarks', 'contested_marks'],
  effectiveDisposals: ['effectiveDisposals', 'effective_disposals'],
  scoreInvolvements: ['scoreInvolvements', 'score_involvements'],
};

function readString(source: RawValueRecord, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

function readNumber(source: RawValueRecord, keys: readonly string[]): number {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value)))
      return Number(value);
  }
  return 0;
}

function readOptionalNumber(source: RawValueRecord, keys: readonly string[]): number | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value)))
      return Number(value);
  }
  return null;
}

function readDate(source: RawValueRecord, keys: readonly string[]): Date | null {
  for (const key of keys) {
    const value = source[key];
    if (value instanceof Date && Number.isFinite(value.getTime())) return value;
    if (typeof value === 'string' || typeof value === 'number') {
      const date = new Date(value);
      if (Number.isFinite(date.getTime())) return date;
    }
  }
  return null;
}

function normalizeStatus(value: unknown): NormalizedGameStatus {
  if (typeof value !== 'string') return 'unknown';
  const normalized = value.toLowerCase();
  if (normalized === 'in_progress' || normalized === 'live') return 'live';
  if (normalized === 'final' || normalized === 'completed' || normalized === 'complete')
    return 'final';
  if (normalized === 'scheduled' || normalized === 'fixture') return 'scheduled';
  return 'unknown';
}

function readCategoryNumber(
  nestedStats: RawValueRecord,
  source: RawValueRecord,
  keys: readonly string[]
): number | null {
  return readOptionalNumber(nestedStats, keys) ?? readOptionalNumber(source, keys);
}

function readCategoryTotals(source: RawValueRecord): {
  totals: CategoryTotals;
  unreportedCategories: ScoringStatKey[];
} {
  const nestedStats =
    source.stats && typeof source.stats === 'object' ? (source.stats as RawValueRecord) : {};
  const totals: CategoryTotals = {};
  const unreportedCategories: ScoringStatKey[] = [];

  for (const [category, aliases] of Object.entries(CATEGORY_FIELD_ALIASES) as Array<
    [FantasyCategoryKey, string[]]
  >) {
    // A missing, null or non-numeric stat is unavailable: reading it as 0 would let a stat the
    // provider never reported win a LOW_WINS category.
    const value = readCategoryNumber(nestedStats, source, aliases);
    if (value === null) unreportedCategories.push(category);
    else totals[category] = value;
  }

  const disposals = readDisposals(nestedStats, source);
  if (disposals === null) unreportedCategories.push('disposals');
  else totals.disposals = disposals;

  return {
    totals,
    unreportedCategories:
      disposals === 0
        ? unreportedCategories.filter(
            (key) => key !== 'disposalEffPct' && key !== 'effectiveDisposals'
          )
        : unreportedCategories,
  };
}

/** Reported disposals, or kicks plus handballs when both are reported; otherwise unavailable. */
function readDisposals(nestedStats: RawValueRecord, source: RawValueRecord): number | null {
  const disposals = readCategoryNumber(nestedStats, source, ['disposals']);
  if (disposals !== null) return disposals;
  const kicks = readCategoryNumber(nestedStats, source, CATEGORY_FIELD_ALIASES.kicks);
  const handballs = readCategoryNumber(nestedStats, source, CATEGORY_FIELD_ALIASES.handballs);
  return kicks === null || handballs === null ? null : kicks + handballs;
}

export function normalizeLiveStatRows(
  rows: readonly RawLiveStatRow[],
  matches: readonly RawRoundMatch[] = []
): NormalizedLiveStatRow[] {
  const matchStatusById = new Map(
    matches.flatMap((match) => {
      const matchId = readString(match, ['match_uid', 'match_id', 'matchUid', 'matchId']);
      return matchId ? [[matchId, normalizeStatus(match.status)] as const] : [];
    })
  );

  return rows.flatMap((row) => {
    const playerId = readString(row, ['player_uid', 'player_id', 'playerUid', 'playerId']);
    if (!playerId) return [];

    const gameStartsAt = readDate(row, ['start_time_utc', 'startsAt', 'matchDate', 'match_date']);
    const matchId = readString(row, ['match_uid', 'match_id', 'matchUid', 'matchId']);
    const gameStatus = matchId ? (matchStatusById.get(matchId) ?? 'unknown') : 'unknown';
    const nestedStats =
      row.stats && typeof row.stats === 'object' ? (row.stats as RawValueRecord) : {};
    const minutes =
      readOptionalNumber(nestedStats, ['minutes']) ?? readOptionalNumber(row, ['minutes']);

    return {
      playerId,
      matchId,
      team: readString(row, ['team', 'club']),
      teamAbbr: readString(row, ['team_abbr', 'teamAbbr']),
      round: readNumber(row, ['round_number', 'round']) || null,
      season: readNumber(row, ['season']) || null,
      gameStartsAt,
      gameStatus,
      statusUnavailable: !gameStartsAt && gameStatus === 'unknown',
      confirmedDidNotPlay: gameStatus === 'final' && minutes === 0,
      ...readCategoryTotals(row),
      lastSeenAt: readDate(row, ['last_seen_at', 'lastSeenAt']),
      ...(row.live === true ? { live: true as const } : {}),
    };
  });
}

export function normalizeRoundMatchStatus(
  rows: readonly RawRoundMatch[]
): NormalizedRoundMatchStatus {
  const matches = rows.map((row) => {
    const startsAt = readDate(row, ['start_time_utc', 'startsAt', 'matchDate', 'match_date']);
    const status = normalizeStatus(row.status);
    return {
      matchId: readString(row, ['match_uid', 'match_id', 'matchUid', 'matchId']),
      startsAt,
      status,
      statusUnavailable: !startsAt && status === 'unknown',
    };
  });

  const starts = matches.flatMap((match) => (match.startsAt ? [match.startsAt] : []));
  return {
    earliestStartAt:
      starts.length > 0 ? new Date(Math.min(...starts.map((date) => date.getTime()))) : null,
    latestEndAt: null,
    anyLive: matches.some((match) => match.status === 'live'),
    allFinal: matches.length > 0 && matches.every((match) => match.status === 'final'),
    hasUnavailableStatus: matches.some((match) => match.statusUnavailable),
    matches,
  };
}
