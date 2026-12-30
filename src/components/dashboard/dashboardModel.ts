import { lineupHref } from '@/components/league/roundChoice';
import { formatLeagueTime } from '@/lib/leagueTime';
import { viewerForfeitLine } from '@/lib/leagues/forfeit';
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

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export { ordinal } from '@/lib/formatters';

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
  if (matchup.scoreUnavailable) return 'Score didn’t load';
  if (matchup.status === 'scheduled') return 'Not started';
  if (matchup.forfeit) return viewerForfeitLine(matchup.forfeit, 'home');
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
        href: lineupHref(league.leagueId, league.lineup.round),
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
        href: status.draftId
          ? `/drafts/${encodeURIComponent(status.draftId)}`
          : `${base}?tab=draft`,
        action: status.draftId ? 'Open lobby' : 'Set draft date',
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
        href: status.draftId
          ? `/drafts/${encodeURIComponent(status.draftId)}`
          : `${base}?tab=draft`,
        action: status.draftId ? 'Open lobby' : 'View draft details',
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

/** Human countdown for an upcoming timestamp, e.g. "47d 18h" or "2h 14m". Null if in the past. */
export function formatCountdown(isoDate: string | null, now: Date): string | null {
  if (!isoDate) return null;
  const diffMs = new Date(isoDate).getTime() - now.getTime();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null;

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days >= 1) return `${days}d ${hours}h`;
  if (hours >= 1) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

export function formatDraftType(draftType: string): string {
  switch (draftType) {
    case 'SNAKE':
      return 'Snake';
    case 'LINEAR':
      return 'Linear';
    case 'AUCTION':
      return 'Auction';
    default:
      return draftType;
  }
}

export function formatScoringMode(scoringMode: string): string {
  switch (scoringMode) {
    case 'H2H_EACH_CATEGORY':
      return 'Each category';
    case 'H2H_MOST_CATEGORIES':
      return 'Most categories';
    default:
      return scoringMode;
  }
}

export interface ClosestCategorySummary {
  key: string;
  shortLabel: string;
  label: string;
  marginText: string;
  result: 'won' | 'lost' | 'drawn';
}

/** Return up to three drawn or tightest categories in a live matchup so managers see swing cats. */
export function closestCategories(matchup: ManagerHomeMatchup): ClosestCategorySummary[] {
  if (matchup.status !== 'live') return [];
  const scored = matchup.categories.filter(
    (category): category is typeof category & { yourValue: number; opponentValue: number } =>
      category.yourValue !== null &&
      category.opponentValue !== null &&
      category.result !== 'pending'
  );
  if (scored.length === 0) return [];

  return [...scored]
    .sort((a, b) => {
      const diffA = Math.abs(a.yourValue - a.opponentValue);
      const diffB = Math.abs(b.yourValue - b.opponentValue);
      const normA = diffA / Math.max(Math.abs(a.yourValue), Math.abs(a.opponentValue), 1);
      const normB = diffB / Math.max(Math.abs(b.yourValue), Math.abs(b.opponentValue), 1);
      return normA - normB;
    })
    .slice(0, 3)
    .map((category) => {
      const absDiff = Math.abs(category.yourValue - category.opponentValue);
      const rounded = Number.isInteger(absDiff) ? absDiff : Number(absDiff.toFixed(1));
      const marginText =
        category.result === 'drawn'
          ? 'Tied'
          : category.result === 'won'
            ? `+${rounded}`
            : `-${rounded}`;
      return {
        key: category.key,
        shortLabel: category.shortLabel,
        label: category.label,
        marginText,
        result: category.result as 'won' | 'lost' | 'drawn',
      };
    });
}
