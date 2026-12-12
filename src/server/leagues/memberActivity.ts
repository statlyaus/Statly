import { publishLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';

export type MemberChange = 'joined' | 'left' | 'removed';

/** Social message event types for membership changes, in the league's Activity channel. */
export const MEMBER_CHANGE_EVENT_TYPES: Record<MemberChange, string> = {
  joined: 'MEMBER_JOINED',
  left: 'MEMBER_LEFT',
  removed: 'MEMBER_REMOVED',
};

const CONTENT: Record<MemberChange, (team: string) => string> = {
  joined: (team) => `${team} joined the league.`,
  left: (team) => `${team} left the league.`,
  removed: (team) => `${team} was removed from the league.`,
};

/**
 * Tells the league who joined or went (Apple HIG, Collaboration and sharing: let people know when
 * collaborators join or leave). Posted after the membership change has committed, so the line only
 * ever reports what persisted. A failed post is logged and does not undo the change, and is not
 * retried. Keyed by the membership and the time of the change, so a manager who leaves and rejoins is
 * announced each time.
 */
export async function announceMemberChange(input: {
  leagueId: string;
  memberId: string;
  teamName: string;
  change: MemberChange;
  /** When the change happened: the join or leave time stored on the membership. */
  at: Date;
}): Promise<void> {
  const { leagueId, memberId, teamName, change, at } = input;
  try {
    await publishLeagueSystemMessage({
      leagueId,
      eventType: MEMBER_CHANGE_EVENT_TYPES[change],
      relatedEntityId: `${memberId}:${at.getTime()}`,
      content: CONTENT[change](teamName),
      context: { change, memberId },
    });
  } catch (error) {
    console.warn('Failed to post a membership change to league activity', {
      leagueId,
      memberId,
      change,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
