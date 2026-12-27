/** Team totals and the best players of one AFL match, added up from its player rows. */

export interface PlayerRow {
  readonly playerName: string;
  /** Club abbreviation. */
  readonly teamAbbr: string;
  readonly stats: unknown;
}

export interface TeamStat {
  readonly label: string;
  readonly home: number;
  readonly away: number;
}

export interface StatLeader {
  readonly label: string;
  readonly value: number;
  /** Everyone level on the best figure. */
  readonly players: readonly { readonly name: string; readonly teamAbbr: string }[];
}

export interface MatchStats {
  readonly teams: readonly TeamStat[];
  readonly leaders: readonly StatLeader[];
}

const TEAM_STATS = {
  disposals: 'Disposals',
  contested_possessions: 'Contested possessions',
  clearances: 'Clearances',
  inside_50s: 'Inside 50s',
  marks: 'Marks',
  tackles: 'Tackles',
  intercepts: 'Intercepts',
  hit_outs: 'Hitouts',
} as const;

const LEADER_STATS = {
  goals: 'Goals',
  disposals: 'Disposals',
  marks: 'Marks',
  tackles: 'Tackles',
  clearances: 'Clearances',
  intercepts: 'Intercepts',
} as const;

function statOf(stats: unknown, key: string): number | null {
  if (typeof stats !== 'object' || stats === null) return null;
  const value: unknown = (stats as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Null unless both clubs have rows. A stat a club has no figures for is left out, not shown as zero. */
export function matchStats(
  rows: readonly PlayerRow[],
  homeAbbr: string,
  awayAbbr: string
): MatchStats | null {
  const total = (abbr: string, key: string): number | null => {
    const values = rows
      .filter((row) => row.teamAbbr === abbr)
      .map((row) => statOf(row.stats, key))
      .filter((value) => value !== null);
    return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) : null;
  };
  const teams = Object.entries(TEAM_STATS).flatMap(([key, label]) => {
    const home = total(homeAbbr, key);
    const away = total(awayAbbr, key);
    return home === null || away === null ? [] : [{ label, home, away }];
  });
  if (teams.length === 0) return null;
  const leaders = Object.entries(LEADER_STATS).flatMap(([key, label]) => {
    const value = Math.max(0, ...rows.map((row) => statOf(row.stats, key) ?? 0));
    if (value === 0) return [];
    const players = rows
      .filter((row) => statOf(row.stats, key) === value)
      .map((row) => ({ name: row.playerName, teamAbbr: row.teamAbbr }));
    return [{ label, value, players }];
  });
  return { teams, leaders };
}
