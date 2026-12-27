import type { LeagueMemberNotificationSettings } from '@/types/leagues';
import {
  DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
  type SocialNotificationPreferences,
} from '@/types/social';

import type { LeagueMembers } from './accountTypes';

export type LeagueSwitches = Required<Omit<LeagueMemberNotificationSettings, 'social'>>;

export interface NotificationSwitches {
  league: LeagueSwitches;
  social: SocialNotificationPreferences;
}

/** One switch by its place in `NotificationSwitches`. */
export type SwitchId =
  | { group: 'league'; key: keyof LeagueSwitches }
  | { group: 'social'; key: keyof SocialNotificationPreferences };

/** A coach who has never saved any has the server's defaults. Null without a team in the league. */
export function readSwitches(
  detail: LeagueMembers,
  userId: string | undefined
): NotificationSwitches | null {
  const mine = detail.members.find((member) => member.userId === userId);
  if (!mine) return null;
  const { social, ...stored } = mine.notificationSettings ?? {};
  return {
    league: {
      tradePush: true,
      waiverPush: true,
      draftReminder: true,
      scoringAlerts: true,
      lineupReminder: true,
      emailNotifications: true,
      ...stored,
    },
    social: { ...DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES, ...social },
  };
}

export function withSwitch(
  switches: NotificationSwitches,
  { group, key }: SwitchId,
  on: boolean
): NotificationSwitches {
  return { ...switches, [group]: { ...switches[group], [key]: on } };
}

interface SwitchWords {
  id: SwitchId;
  title: string;
  detail: string;
}

/** `scoringAlerts` is stored but nothing is sent for it yet, so no switch claims otherwise. */
export const LEAGUE_SWITCHES: readonly SwitchWords[] = [
  {
    id: { group: 'league', key: 'draftReminder' },
    title: 'Draft',
    detail: 'Before the draft starts, and when it is your pick',
  },
  {
    id: { group: 'league', key: 'lineupReminder' },
    title: 'Lineup',
    detail: 'Before it locks, when your team needs a change',
  },
  {
    id: { group: 'league', key: 'tradePush' },
    title: 'Trades',
    detail: 'Offers to you and answers to yours',
  },
  {
    id: { group: 'league', key: 'waiverPush' },
    title: 'Waivers',
    detail: 'How your claims went',
  },
];

export const SOCIAL_SWITCHES: readonly SwitchWords[] = [
  {
    id: { group: 'social', key: 'chatInApp' },
    title: 'Chat',
    detail: 'Direct messages, and the unread count on the Chat tab',
  },
  {
    id: { group: 'social', key: 'mentions' },
    title: 'Mentions',
    detail: 'When someone mentions your team',
  },
  {
    id: { group: 'social', key: 'announcements' },
    title: 'Announcements',
    detail: 'From your commissioner',
  },
  {
    id: { group: 'social', key: 'ownPostReplies' },
    title: 'Replies to your posts',
    detail: 'On the message board',
  },
  {
    id: { group: 'social', key: 'tradeDiscussions' },
    title: 'Trade talk',
    detail: 'New posts in the Trades category',
  },
  {
    id: { group: 'social', key: 'boardPosts' },
    title: 'Every board post',
    detail: 'New posts in any category',
  },
  {
    id: { group: 'social', key: 'systemActivityInApp' },
    title: 'League activity',
    detail: 'Count new drafts, trades and scores as unread',
  },
];
