import type { LeagueJoinStatus } from '@/types/leagues';

import { hasDraftStarted, type DraftStartedFields } from './draftStarted';
import { isLeagueAtCapacity } from './leagueCapacity';

/** Leagues created before settings were required fall back to the default league size. */
const DEFAULT_MAX_TEAMS = 12;

export function leagueMaxTeams(settings: { maxTeams: number } | null | undefined): number {
  return settings?.maxTeams ?? DEFAULT_MAX_TEAMS;
}

/**
 * The one test for "can a new team join", shared by the join command, the invite preview and every
 * page that shows an invite. Publication built fixtures for the teams it had, so a team joining later
 * would never play. A departure before the draft withdraws the fixture, which opens joining again.
 */
export function leagueJoinStatus({
  draft,
  settings,
  activeMemberCount,
}: {
  draft: DraftStartedFields | null | undefined;
  settings:
    | { maxTeams: number; competitionStatus: string; competitionPublishedAt: Date | null }
    | null
    | undefined;
  activeMemberCount: number;
}): LeagueJoinStatus {
  if (hasDraftStarted(draft)) return 'draft_started';
  if (settings && (settings.competitionPublishedAt || settings.competitionStatus !== 'SETUP')) {
    return 'competition_published';
  }
  return isLeagueAtCapacity({ activeMemberCount, maxTeams: leagueMaxTeams(settings) })
    ? 'full'
    : 'open';
}
