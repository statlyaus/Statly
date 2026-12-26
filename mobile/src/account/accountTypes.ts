import type { LeagueMemberNotificationSettings } from '@/types/leagues';

/** PATCH /api/account */
export interface SavedDisplayName {
  displayName: string;
}

/** GET /api/leagues/[id]. Only the coach's own row carries `notificationSettings`. */
export interface LeagueMembers {
  members: Array<{
    userId: string;
    notificationSettings?: LeagueMemberNotificationSettings;
  }>;
}

/** PATCH /api/leagues/[id]/members/me */
export interface SavedMember {
  member: { teamName: string };
}
