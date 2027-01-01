import { lineupHref } from '@/components/league/roundChoice';
import type { ManagerHomeLeague, ManagerHomeLeagueStatus } from '@/server/dashboard/managerHome';

export interface NeedsYouItem {
  key: string;
  priority: number;
  title: string;
  league: ManagerHomeLeague;
  href: string;
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export { ordinal } from '@/lib/formatters';

/** A draft further off than this is on its card's countdown, and is not yet a job for today. */
const DRAFT_SOON_MS = 7 * 24 * 60 * 60 * 1000;

/** Rank the real, actionable decisions across every league. Nothing here is estimated. */
export function buildNeedsYou(leagues: ManagerHomeLeague[], now: Date): NeedsYouItem[] {
  const items: NeedsYouItem[] = [];

  for (const league of leagues) {
    const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
    const { status } = league;

    if (status.kind === 'draft_live') {
      items.push({
        key: `${league.leagueId}:draft-live`,
        priority: 0,
        title: 'Your draft is live',
        league,
        href: `/drafts/${encodeURIComponent(status.draftId)}`,
      });
    }

    if (league.tradeOffersAwaitingYou.count > 0) {
      items.push({
        key: `${league.leagueId}:trades`,
        priority: 1,
        title: plural(league.tradeOffersAwaitingYou.count, 'trade offer', 'trade offers'),
        league,
        href: `${base}?tab=trades`,
      });
    }

    if (league.lineup && league.lineup.filled < league.lineup.required) {
      const empty = league.lineup.required - league.lineup.filled;
      items.push({
        key: `${league.leagueId}:lineup`,
        priority: 2,
        title: plural(empty, 'empty lineup spot', 'empty lineup spots'),
        league,
        href: lineupHref(league.leagueId, league.lineup.round),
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
        league,
        href: status.draftId
          ? `/drafts/${encodeURIComponent(status.draftId)}`
          : `${base}?tab=draft`,
      });
    }

    if (
      status.kind === 'draft_scheduled' &&
      status.startsAt &&
      new Date(status.startsAt).getTime() > now.getTime() &&
      new Date(status.startsAt).getTime() - now.getTime() <= DRAFT_SOON_MS
    ) {
      items.push({
        key: `${league.leagueId}:draft-scheduled`,
        priority: 4,
        title: 'Prepare for your draft',
        league,
        href: status.draftId
          ? `/drafts/${encodeURIComponent(status.draftId)}`
          : `${base}?tab=draft`,
      });
    }

    if (status.kind === 'draft_paused') {
      items.push({
        key: `${league.leagueId}:draft-paused`,
        priority: 5,
        title: 'Your draft is paused',
        league,
        href: `/drafts/${encodeURIComponent(status.draftId)}`,
      });
    }

    if (league.pendingWaiverClaims > 0) {
      items.push({
        key: `${league.leagueId}:waivers`,
        priority: 6,
        title: plural(league.pendingWaiverClaims, 'waiver claim', 'waiver claims'),
        league,
        href: `${base}?tab=waivers`,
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
