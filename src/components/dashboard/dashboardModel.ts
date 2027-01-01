import { ordinal } from '@/lib/formatters';
import { formatLeagueDate, formatLeagueTime } from '@/lib/leagueTime';
import { viewerForfeitLine } from '@/lib/leagues/forfeit';
import type {
  ManagerHomeLeague,
  ManagerHomeLeagueStatus,
  ManagerHomeMatchup,
  ManagerHomeRecord,
} from '@/server/dashboard/managerHome';

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export const statusOrder: Record<ManagerHomeLeagueStatus['kind'], number> = {
  round_live: 0,
  draft_live: 1,
  round_upcoming: 2,
  draft_paused: 3,
  draft_scheduled: 4,
  season_setup: 5,
  season_complete: 6,
};

/** Put the leagues with something happening first; keep the server order otherwise. */
export function sortLeagues(leagues: ManagerHomeLeague[]): ManagerHomeLeague[] {
  return [...leagues].sort((a, b) => statusOrder[a.status.kind] - statusOrder[b.status.kind]);
}

/** Human countdown for an upcoming timestamp, e.g. "47 days" or "2h 14m". Null if in the past. */
export function formatCountdown(isoDate: string | null, now: Date): string | null {
  if (!isoDate) return null;
  const diffMs = new Date(isoDate).getTime() - now.getTime();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null;

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days >= 1) return plural(days, 'day', 'days');
  if (hours >= 1) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

/** One part of the bar under a league: yours (or filled), nobody's yet, or theirs. */
export type BarPart = 'yours' | 'open' | 'theirs';

/** What a league's row says, whatever the league is up to, so every row keeps the same columns. */
export interface Scoreboard {
  status: string;
  live: boolean;
  final: boolean;
  /** Categories won, yours then theirs. */
  score: readonly [number, number] | null;
  /** The large words in the score's place when there is no score. */
  headline: string;
  yourDetail: string | null;
  /** The other team, or the fact about the league that stands in its place. */
  other: { title: string; detail: string | null } | null;
  bar: BarPart[];
  /** A sentence in the bar's place. */
  note: string | null;
}

/** The categories a row can open: none before there is a score, and none when nobody won. */
export function shownCategories({ matchup }: ManagerHomeLeague): ManagerHomeMatchup['categories'] {
  const scored = matchup?.opponent && matchup.status !== 'scheduled' && !matchup.scoreUnavailable;
  return scored && matchup.forfeit !== 'both' ? matchup.categories : [];
}

function recordLine(record: ManagerHomeRecord | null): string | null {
  if (!record) return null;
  const draws = record.draws > 0 ? `–${record.draws}` : '';
  return `${record.wins}–${record.losses}${draws}, ${ordinal(record.rank)}`;
}

function parts(yours: number, open: number, theirs = 0): BarPart[] {
  const run = (part: BarPart, count: number) => Array<BarPart>(Math.max(0, count)).fill(part);
  return [...run('yours', yours), ...run('open', open), ...run('theirs', theirs)];
}

function startOf(startsAt: string, timeZone: string) {
  return {
    title: formatLeagueDate(startsAt, timeZone),
    detail: formatLeagueTime(startsAt, timeZone, 'time'),
  };
}

function matchupScoreboard(league: ManagerHomeLeague, matchup: ManagerHomeMatchup): Scoreboard {
  const { opponent, yourCategoryWins: yours, opponentCategoryWins: theirs } = matchup;
  const scheduled = matchup.status === 'scheduled';
  const scored = Boolean(opponent) && !scheduled && !matchup.scoreUnavailable;
  const note = !opponent
    ? null
    : matchup.scoreUnavailable
      ? 'Score didn’t load'
      : scheduled
        ? matchup.startsAt && formatLeagueTime(matchup.startsAt, league.timeZone)
        : matchup.forfeit && viewerForfeitLine(matchup.forfeit, 'home');
  return {
    status: matchup.roundLabel,
    live: matchup.status === 'live',
    final: matchup.status === 'final',
    score: scored ? [yours, theirs] : null,
    headline: opponent ? 'v' : 'Bye',
    yourDetail: recordLine(league.record),
    other: opponent && { title: opponent.teamName, detail: recordLine(opponent.record) },
    bar: scored && !note ? parts(yours, matchup.categories.length - yours - theirs, theirs) : [],
    note: note || null,
  };
}

export function buildScoreboard(league: ManagerHomeLeague, now: Date): Scoreboard {
  const { status, record, memberCount, maxTeams, timeZone } = league;
  const teams = `${memberCount} of ${maxTeams} teams`;
  const places = parts(memberCount, maxTeams - memberCount);
  const row = { live: false, final: false, score: null, other: null, bar: [], note: null };

  switch (status.kind) {
    case 'draft_live':
      return {
        ...row,
        status: 'Draft',
        live: true,
        headline: `Pick ${status.currentPick}`,
        yourDetail: null,
        other: { title: `of ${status.totalPicks}`, detail: null },
      };
    case 'draft_paused':
      return { ...row, status: 'Draft', headline: 'Paused', yourDetail: null };
    case 'draft_scheduled':
      return {
        ...row,
        status: 'Draft',
        headline: status.startsAt
          ? (formatCountdown(status.startsAt, now) ?? 'Overdue')
          : 'No date',
        yourDetail: teams,
        other: status.startsAt ? startOf(status.startsAt, timeZone) : null,
        bar: places,
      };
  }
  if (league.matchup) return matchupScoreboard(league, league.matchup);

  const yourDetail = recordLine(record);
  const startsAt = status.kind === 'round_upcoming' ? status.startsAt : null;
  const countdown = formatCountdown(startsAt, now);
  const label =
    'roundLabel' in status
      ? status.roundLabel
      : status.kind === 'season_complete'
        ? 'Season complete'
        : 'Season setup';
  const season = { ...row, status: label, live: status.kind === 'round_live', yourDetail };
  if (startsAt && countdown) {
    return { ...season, headline: countdown, other: startOf(startsAt, timeZone) };
  }
  return record
    ? {
        ...season,
        headline: ordinal(record.rank),
        other: { title: `of ${record.teams} teams`, detail: null },
      }
    : { ...season, headline: plural(memberCount, 'team', 'teams') };
}
