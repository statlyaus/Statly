import type { Href } from 'expo-router';

import { viewerForfeitLine } from '@/lib/leagues/forfeit';
import { formatLeagueTime } from '@/lib/leagueTime';

import type { HomeLeague, HomeMatchup } from '~/api/types';
import { plural } from '~/lib/words';

export interface Todo {
  key: string;
  title: string;
  detail?: string;
  href: Href;
}

export function resultLine(matchup: HomeMatchup): string {
  if (!matchup.opponent) return 'You have a bye';
  if (matchup.scoreUnavailable) return 'Score didn’t load';
  if (matchup.status === 'scheduled') return 'Not started';
  if (matchup.forfeit) return viewerForfeitLine(matchup.forfeit, 'home');
  const diff = matchup.yourCategoryWins - matchup.opponentCategoryWins;
  const margin = plural(Math.abs(diff), 'category', 'categories');
  if (matchup.status === 'final') {
    return diff > 0 ? `You won by ${margin}` : diff < 0 ? `You lost by ${margin}` : 'Drawn';
  }
  return diff > 0 ? `You lead by ${margin}` : diff < 0 ? `You trail by ${margin}` : 'Level';
}

export function statusLine(league: HomeLeague, now: Date): string {
  const { status, timeZone } = league;
  switch (status.kind) {
    case 'draft_live':
      return 'Draft live';
    case 'draft_paused':
      return 'Draft paused';
    case 'draft_scheduled':
      if (!status.startsAt) return 'Draft time not set';
      return new Date(status.startsAt) > now
        ? `Draft ${formatLeagueTime(status.startsAt, timeZone)}`
        : `Draft not started. It was set for ${formatLeagueTime(status.startsAt, timeZone)}`;
    case 'round_live':
      return `${status.roundLabel} live`;
    case 'round_upcoming':
      return status.startsAt
        ? `${status.roundLabel} starts ${formatLeagueTime(status.startsAt, timeZone)}`
        : `${status.roundLabel} next`;
    case 'season_complete':
      return 'Season complete';
    case 'season_setup':
      return 'Season being set up';
  }
}

/** What this league is waiting on the coach for, most urgent first. */
export function todos(league: HomeLeague): Todo[] {
  const { status, lineup, timeZone, tradeOffersAwaitingYou: offers } = league;
  const list: Todo[] = [];
  if (status.kind === 'draft_live') {
    list.push({
      key: 'draft',
      title: 'Your draft is live',
      detail: `Pick ${status.currentPick} of ${status.totalPicks}`,
      href: { pathname: '/draft/[draftId]', params: { draftId: status.draftId } },
    });
  }
  if (offers.count > 0) {
    list.push({
      key: 'trades',
      title: `Answer ${plural(offers.count, 'trade offer', 'trade offers')}`,
      detail: offers.earliestExpiresAt
        ? `First one expires ${formatLeagueTime(offers.earliestExpiresAt, timeZone)}`
        : undefined,
      href: '/trades',
    });
  }
  if (lineup && lineup.filled < lineup.required) {
    list.push({
      key: 'lineup',
      title: `Fill ${plural(lineup.required - lineup.filled, 'empty spot', 'empty spots')} for ${lineup.roundLabel}`,
      detail: lineup.locksAt ? `Locks ${formatLeagueTime(lineup.locksAt, timeZone)}` : undefined,
      href: '/team',
    });
  }
  if ((status.kind === 'draft_scheduled' || status.kind === 'draft_paused') && status.draftId) {
    list.push({
      key: 'draft',
      title: status.kind === 'draft_paused' ? 'Your draft is paused' : 'Get ready for your draft',
      detail:
        status.kind === 'draft_paused'
          ? 'It resumes when your commissioner restarts the clock'
          : 'Queue the players you want',
      href: { pathname: '/draft/[draftId]', params: { draftId: status.draftId } },
    });
  }
  if (league.pendingWaiverClaims > 0) {
    list.push({
      key: 'waivers',
      title: plural(league.pendingWaiverClaims, 'waiver claim waiting', 'waiver claims waiting'),
      detail: 'Decided at the next waiver run',
      href: '/waivers',
    });
  }
  return list;
}
