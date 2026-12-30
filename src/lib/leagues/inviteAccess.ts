import type { LeagueJoinStatus } from '@/types/leagues';

/**
 * Who an invite lets in, in one line (Apple HIG, Collaboration and sharing: a short summary of the
 * sharing permissions). It matches the join command: a code works until the league is full, its
 * competition is published or its draft starts (`leagueJoinStatus` in src/server/leagues/joinStatus.ts).
 * It works again if the fixture is withdrawn because a coach left before the draft.
 */
export const INVITE_ACCESS_SUMMARY =
  'Anyone with the link or code can join until the league is full, its fixtures are set or the draft starts.';

/** Why the code lets nobody else in, for the pages that would otherwise show it. */
export const INVITE_CLOSED_REASONS: Record<Exclude<LeagueJoinStatus, 'open'>, string> = {
  full: 'Every spot is taken, so no one else can join.',
  competition_published: 'The fixtures are set, so no one else can join.',
  draft_started: 'The draft has started, so no one else can join.',
};
