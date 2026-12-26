import type { LeagueMemberNotificationSettings } from '@/types/leagues';

/** PATCH /api/account */
export interface SavedDisplayName {
  displayName: string;
}

/** GET /api/leagues/[id]. Only the coach's own row carries `notificationSettings`. */
export interface LeagueMembers {
  members: {
    userId: string;
    notificationSettings?: LeagueMemberNotificationSettings;
  }[];
}

/** PATCH /api/leagues/[id]/members/me */
export interface SavedMember {
  member: { teamName: string };
}
