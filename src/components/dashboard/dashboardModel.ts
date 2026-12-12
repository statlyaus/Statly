import { formatLeagueTime } from '@/lib/leagueTime';
import type {
  ManagerHomeLeague,
  ManagerHomeLeagueStatus,
  ManagerHomeMatchup,
} from '@/server/dashboard/managerHome';

export interface NeedsYouItem {
  key: string;
  priority: number;
  title: string;
  detail: string;
  leagueLabel: string;
  href: string;
  action: string;
}

export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function ordinal(value: number): string {
  const tens = value % 100;
  if (tens >= 11 && tens <= 13) return `${value}th`;
  return `${value}${['th', 'st', 'nd', 'rd'][value % 10] ?? 'th'}`;
}

export function leagueStatusLabel(
  status: ManagerHomeLeagueStatus,
  timeZone: string,
  now: Date
): string {
  switch (status.kind) {
    case 'draft_live':
      return 'Draft live';
    case 'draft_paused':
      return 'Draft paused';
    case 'draft_scheduled':
      if (!status.startsAt) return 'Draft not scheduled';
      return new Date(status.startsAt).getTime() > now.getTime()
        ? `Draft ${formatLeagueTime(status.startsAt, timeZone)}`
        : `Draft not started (was set for ${formatLeagueTime(status.startsAt, timeZone)})`;
    case 'round_live':
      return `${status.roundLabel} live`;
    case 'round_upcoming':
      return status.startsAt
        ? `${status.roundLabel} starts ${formatLeagueTime(status.startsAt, timeZone)}`
        : `${status.roundLabel} next`;
    case 'season_complete':
      return 'Season complete';
    case 'season_setup':
      return 'Season setup';
  }
}

/** Plain-language result line, e.g. "You lead by 3 categories". */
export function matchupResultLine(matchup: ManagerHomeMatchup): string {
  const diff = matchup.yourCategoryWins - matchup.opponentCategoryWins;
  const margin = plural(Math.abs(diff), 'category', 'categories');
  if (matchup.status === 'scheduled') return 'Not started';
  if (matchup.status === 'final') {
    return diff > 0 ? `You won by ${margin}` : diff < 0 ? `You lost by ${margin}` : 'Drawn';
  }
  return diff > 0 ? `You lead by ${margin}` : diff < 0 ? `You trail by ${margin}` : 'Level';
}

/** Rank the real, actionable decisions across every league. Nothing here is estimated. */
export function buildNeedsYou(leagues: ManagerHomeLeague[], now: Date): NeedsYouItem[] {
  const items: NeedsYouItem[] = [];

  for (const league of leagues) {
    const leagueLabel = `${league.teamName} · ${league.leagueName}`;
    const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
    const { status } = league;

    if (status.kind === 'draft_live') {
      items.push({
        key: `${league.leagueId}:draft-live`,
        priority: 0,
        title: 'Your draft is live',
        detail: `Pick ${status.currentPick} of ${status.totalPicks} is on the clock.`,
        leagueLabel,
        href: `/drafts/${encodeURIComponent(status.draftId)}`,
        action: 'Enter draft room',
      });
    }

    if (league.tradeOffersAwaitingYou.count > 0) {
      const expiry = league.tradeOffersAwaitingYou.earliestExpiresAt;
      items.push({
        key: `${league.leagueId}:trades`,
        priority: 1,
        title: `${plural(league.tradeOffersAwaitingYou.count, 'trade offer', 'trade offers')} to answer`,
        detail: expiry ? `First expires ${formatLeagueTime(expiry, league.timeZone)}.` : '',
        leagueLabel,
        href: `${base}?tab=trades`,
        action: 'Review',
      });
    }

    if (league.lineup && league.lineup.filled < league.lineup.required) {
      const empty = league.lineup.required - league.lineup.filled;
      items.push({
        key: `${league.leagueId}:lineup`,
        priority: 2,
        title: `${plural(empty, 'empty lineup spot', 'empty lineup spots')} for ${league.lineup.roundLabel}`,
        detail: league.lineup.locksAt
          ? `Locks ${formatLeagueTime(league.lineup.locksAt, league.timeZone)}.`
          : '',
        leagueLabel,
        href: `${base}?tab=lineup`,
        action: 'Set lineup',
      });
    }

    if (
      status.kind === 'draft_scheduled' &&
      status.startsAt &&
      league.role === 'commissioner' &&
      new Date(status.startsAt).getTime() <= now.getTime()
    ) {
      items.push({
        key: `${league.leagueId}:draft-overdue`,
        priority: 3,
        title: 'Your draft has not started',
        detail: `It was set for ${formatLeagueTime(status.startsAt, league.timeZone)}.`,
        leagueLabel,
        href: status.draftId ? `/drafts/${encodeURIComponent(status.draftId)}` : base,
        action: 'Open lobby',
      });
    }

    if (
      status.kind === 'draft_scheduled' &&
      status.startsAt &&
      new Date(status.startsAt).getTime() > now.getTime()
    ) {
      items.push({
        key: `${league.leagueId}:draft-scheduled`,
        priority: 4,
        title: 'Prepare for your draft',
        detail: `Starts ${formatLeagueTime(status.startsAt, league.timeZone)}.`,
        leagueLabel,
        href: status.draftId ? `/drafts/${encodeURIComponent(status.draftId)}` : base,
        action: 'Open lobby',
      });
    }

    if (status.kind === 'draft_paused') {
      items.push({
        key: `${league.leagueId}:draft-paused`,
        priority: 5,
        title: 'Your draft is paused',
        detail: 'It resumes when the commissioner restarts the clock.',
        leagueLabel,
        href: `/drafts/${encodeURIComponent(status.draftId)}`,
        action: 'Open',
      });
    }

    if (league.pendingWaiverClaims > 0) {
      items.push({
        key: `${league.leagueId}:waivers`,
        priority: 6,
        title: `${plural(league.pendingWaiverClaims, 'waiver claim', 'waiver claims')} pending`,
        detail: 'Processed at the next waiver run.',
        leagueLabel,
        href: `${base}?tab=waivers`,
        action: 'View',
      });
    }
  }

  return items.sort((a, b) => a.priority - b.priority);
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
