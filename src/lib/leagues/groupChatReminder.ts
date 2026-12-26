import { formatLeagueDayAndTime } from '@/lib/leagueTime';
import { leagueTabUrl } from '@/lib/statlyOrigins';

interface ReminderLeague {
  id: string;
  name: string;
  timeZone?: string;
}

/** The message a commissioner pastes in the group chat before draft night. */
export function buildDraftReminder(league: ReminderLeague, startsAt: Date): string {
  return [
    `${league.name} drafts on ${formatLeagueDayAndTime(startsAt, league.timeZone)}.`,
    'Queue the players you want before then. If your clock runs out, Statly picks from your queue first.',
    `Draft room: ${leagueTabUrl(league.id, 'draft')}`,
  ].join('\n');
}

/** The message for the week's lineup lock: the whole round's, or its first game's. */
export function buildLineupLockReminder(
  league: ReminderLeague,
  lock: { round: number; at: Date; wholeRound: boolean }
): string {
  const when = formatLeagueDayAndTime(lock.at, league.timeZone);
  return [
    lock.wholeRound
      ? `${league.name}: Round ${lock.round} lineups lock on ${when}.`
      : `${league.name}: Round ${lock.round} starts on ${when}. Each player locks when their game starts.`,
    `Set your lineup: ${leagueTabUrl(league.id, 'lineup')}`,
  ].join('\n');
}
