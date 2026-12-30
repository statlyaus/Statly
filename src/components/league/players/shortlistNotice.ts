import { formatLeagueDayAndTime } from '@/lib/leagueTime';
import type { League } from '@/types/leagues';

/**
 * Why a league with no draft has no watchlist or queue yet. A saved start time makes the draft once
 * there is a second team, unless it had already passed by then.
 */
export function shortlistNotice(
  league: Pick<League, 'draftDate' | 'timeZone'>,
  now = new Date()
): string {
  if (!league.draftDate) {
    return 'Your watchlist and queue open once your commissioner sets the draft time.';
  }
  if (new Date(league.draftDate).getTime() <= now.getTime()) {
    return 'The draft time has passed. Your watchlist and queue open once your commissioner sets a new one.';
  }
  return `The draft starts on ${formatLeagueDayAndTime(league.draftDate, league.timeZone)}. Your watchlist and queue open once a second team joins.`;
}
