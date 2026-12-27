import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import { formatLeagueTime } from '@/lib/leagueTime';

import type {
  LeaguePlayerDetail,
  LeaguePlayerStatus,
  PlayerMatch,
  StatAverages,
  StatColumn,
} from './playersTypes';

export const AVAILABILITY = {
  all: 'Everyone',
  free_agent: 'Free agents',
  waivers: 'On waivers',
  owned: 'On a team',
} as const;
export type AvailabilityFilter = keyof typeof AVAILABILITY;

const POSITIONS: Record<string, string> = {
  DEF: 'Defenders',
  MID: 'Midfielders',
  RUC: 'Rucks',
  FWD: 'Forwards',
};
export const positionName = (position: string): string => POSITIONS[position] ?? position;

/** "Contested Possessions" in the shared table, "Contested possessions" on the page. */
export function statName(column: Pick<StatColumn, 'label'>): string {
  return column.label.charAt(0) + column.label.slice(1).toLowerCase();
}

export function sortName(sort: string, columns: readonly StatColumn[]): string {
  if (sort === 'name') return 'Name';
  const column = columns.find((entry) => entry.key === sort);
  return column ? statName(column) : 'Best overall';
}

export function formatStat(
  value: number | null | undefined,
  column: Pick<StatColumn, 'format'>
): string {
  if (typeof value !== 'number') return '–';
  const digits = column.format === 'decimal' ? 2 : 1;
  const words = value.toLocaleString('en-AU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return column.format === 'percentage' ? `${words}%` : words;
}

/** The few stats a list row has room for: the one it is sorted by, then the league's first ones. */
export function rowColumns(columns: readonly StatColumn[], sort: string): StatColumn[] {
  const sorted = columns.filter((column) => column.key === sort);
  return [...sorted, ...columns.filter((column) => column.key !== sort)].slice(0, 4);
}

/** "Goals 1.2, tackles 4.5", for a screen reader. */
export function spokenStats(columns: readonly StatColumn[], averages: StatAverages): string {
  return columns
    .map((column) => {
      const value = averages[column.key];
      return `${statName(column)} ${typeof value === 'number' ? formatStat(value, column) : 'not recorded'}`;
    })
    .join(', ');
}

export function statusLine(status: LeaguePlayerStatus, timeZone: string): string {
  switch (status.kind) {
    case 'free_agent':
      return 'Free agent';
    case 'waivers':
      return `On waivers until ${formatLeagueTime(status.decidedAt, timeZone)}`;
    case 'owned':
      return `With ${status.teamName}`;
    case 'yours':
      return 'On your team';
  }
}

const MATCH_STAT: Partial<Record<FantasyCategoryKey, string>> = {
  disposalEffPct: 'disposal_efficiency',
  timeOnGroundPct: 'time_on_ground_percentage',
};

/** The match log names stats as the import does: `inside50s` is `inside_50s`. */
export function matchStat(match: PlayerMatch, key: FantasyCategoryKey): number | null {
  const name = MATCH_STAT[key] ?? key.replace(/[A-Z]|\d+/g, (part) => `_${part.toLowerCase()}`);
  return match.stats[name] ?? null;
}

export function formatMatchStat(
  match: PlayerMatch,
  column: Pick<StatColumn, 'key' | 'format'>
): string {
  const value = matchStat(match, column.key);
  if (value === null) return '–';
  const words = value.toLocaleString('en-AU', { maximumFractionDigits: 0 });
  return column.format === 'percentage' ? `${words}%` : words;
}

/** What you can do with a player, and why when that is nothing. */
export type PlayerMove =
  { kind: 'add' | 'claim' | 'trade' | 'drop'; note: string } | { kind: null; note: string };

export function playerMove(
  { status, closedReason }: Pick<LeaguePlayerDetail, 'status' | 'closedReason'>,
  timeZone: string
): PlayerMove {
  if (closedReason) return { kind: null, note: closedReason };
  switch (status.kind) {
    case 'free_agent':
      return { kind: 'add', note: 'Free agent. Joins your team straight away.' };
    case 'waivers':
      return {
        kind: 'claim',
        note: `${statusLine(status, timeZone)}. Put in a claim, and the waiver run decides who gets the player.`,
      };
    case 'owned':
      return {
        kind: 'trade',
        note: `With ${status.teamName}. A trade is the only way to get the player.`,
      };
    case 'yours':
      return { kind: 'drop', note: 'On your team.' };
  }
}
